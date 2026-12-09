import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveHatHome } from "@hat/core/home";
import { detectLocale, type Locale, translate } from "@hat/i18n";
import pkg from "../package.json" with { type: "json" };
import type { Prompter } from "./ui/prompter.ts";

export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
}

export interface CommandResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** Everything a command touches from the outside world, injectable for tests. */
export interface CliContext {
  io: Io;
  env: NodeJS.ProcessEnv;
  cwd: string;
  userHome: string;
  home: string;
  locale: Locale;
  version: string;
  /** Directory of the built CLI (contains hook.cjs and web/). */
  distDir: string;
  nodePath: string;
  platform: NodeJS.Platform;
  isTTY: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  run: (argv: string[], cwd: string) => CommandResult;
  /** Guided-UI factory (ADR 0025); tests inject a scripted one. */
  prompter?: (args: ParsedArgs) => Promise<Prompter>;
  /** Asks a question on a TTY; returns the default when not interactive. */
  ask: (question: string, choices: string[], fallback: string) => Promise<string>;
}

export function defaultDistDir(): string {
  // In the bundle this file is dist/bin.js; in tests it is src/context.ts.
  const here = dirname(fileURLToPath(import.meta.url));
  return here.endsWith("src") ? join(here, "..", "dist") : here;
}

export function createContext(
  io: Io,
  env: NodeJS.ProcessEnv = process.env,
  overrides: Partial<CliContext> = {},
): CliContext {
  const locale = overrides.locale ?? detectLocale(env);
  const userHome = overrides.userHome ?? homedir();
  return {
    io,
    env,
    cwd: process.cwd(),
    userHome,
    home: resolveHatHome(env, userHome),
    locale,
    version: pkg.version,
    distDir: defaultDistDir(),
    nodePath: process.execPath,
    platform: process.platform,
    isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    t: (key, params = {}) =>
      translate(
        locale,
        key,
        Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
      ),
    run: (argv, cwd) => {
      const [cmd, ...args] = argv as [string, ...string[]];
      // Windows needs a shell to run .cmd shims such as claude.cmd; quote arguments with spaces.
      const win = process.platform === "win32";
      const quoted = win
        ? args.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))
        : args;
      const r = spawnSync(win && /\s/.test(cmd) ? `"${cmd}"` : cmd, quoted, {
        cwd,
        encoding: "utf8",
        shell: win,
        timeout: 60_000,
      });
      return {
        status: r.status ?? 1,
        stdout: r.stdout ?? "",
        stderr: r.stderr ?? String(r.error ?? ""),
      };
    },
    ask: async (question, choices, fallback) => {
      if (!(process.stdin.isTTY && process.stdout.isTTY)) return fallback;
      const { createInterface } = await import("node:readline/promises");
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        const answer = (
          await rl.question(`${question} [${choices.join("/")}] (${fallback}) `)
        ).trim();
        return choices.includes(answer) ? answer : fallback;
      } finally {
        rl.close();
      }
    },
    ...overrides,
  };
}

export interface ParsedArgs {
  command: string | undefined;
  positionals: string[];
  flags: Record<string, string | true>;
}

/** Minimal flag parser: `--flag`, `--key value`, `--key=value`. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const flags: Record<string, string | true> = {};
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg.startsWith("--")) {
      const [key, inline] = arg.slice(2).split("=", 2) as [string, string | undefined];
      const next = argv[i + 1];
      if (inline !== undefined) flags[key] = inline;
      else if (next !== undefined && !next.startsWith("-") && VALUE_FLAGS.has(key)) {
        flags[key] = next;
        i++;
      } else flags[key] = true;
    } else if (arg === "-h") flags.help = true;
    else if (arg === "-v") flags.version = true;
    else positionals.push(arg);
  }
  const [command, ...rest] = positionals;
  return { command, positionals: rest, flags };
}

const VALUE_FLAGS = new Set(["agent", "scope", "mode", "port", "output", "report", "since"]);

export function flag(args: ParsedArgs, name: string): string | undefined {
  const value = args.flags[name];
  return typeof value === "string" ? value : undefined;
}
