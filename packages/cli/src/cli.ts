import { existsSync } from "node:fs";
import { join } from "node:path";
import { detectLocale, type Locale, translate } from "@hat/i18n";
import { DATABASE_FILENAME, EventStore, resolveHatHome } from "@hat/store";
import pkg from "../package.json" with { type: "json" };

export const COMMANDS = [
  "init",
  "start",
  "status",
  "doctor",
  "verify",
  "export",
  "uninstall",
] as const;
export type Command = (typeof COMMANDS)[number];

/** Development commands, not listed in help (brief §9: `hat rebuild`). */
export const INTERNAL_COMMANDS = ["rebuild"] as const;

export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
}

function help(locale: Locale): string {
  const t = (key: string) => translate(locale, key);
  const pad = Math.max(...COMMANDS.map((c) => c.length), "--version".length) + 2;
  return [
    `${t("app.name")}: ${t("app.fullName")} v${pkg.version}`,
    "",
    t("cli.usage"),
    "",
    t("cli.commandsHeading"),
    ...COMMANDS.map((c) => `  ${c.padEnd(pad)}${t(`cli.commands.${c}`)}`),
    "",
    t("cli.optionsHeading"),
    `  ${"--help".padEnd(pad)}${t("cli.options.help")}`,
    `  ${"--version".padEnd(pad)}${t("cli.options.version")}`,
  ].join("\n");
}

/** Opens the store if the database exists; otherwise prints a hint and returns null. */
function openExistingStore(env: NodeJS.ProcessEnv, locale: Locale, io: Io): EventStore | null {
  const path = join(resolveHatHome(env), DATABASE_FILENAME);
  if (!existsSync(path)) {
    io.out(translate(locale, "cli.noData", { path }));
    return null;
  }
  return EventStore.open(path);
}

function verify(env: NodeJS.ProcessEnv, locale: Locale, io: Io): number {
  const store = openExistingStore(env, locale, io);
  if (!store) {
    return 0;
  }
  try {
    const result = store.verify();
    if (result.ok) {
      io.out(translate(locale, "cli.verifyOk", { count: String(result.count) }));
      return 0;
    }
    const reason = result.firstBreak?.reason ?? "malformed";
    io.err(
      translate(locale, "cli.verifyBroken", {
        seq: String(result.firstBreak?.seq ?? 0),
        reason: translate(locale, `cli.reasons.${reason}`),
        count: String(result.count),
      }),
    );
    return 1;
  } finally {
    store.close();
  }
}

function rebuild(env: NodeJS.ProcessEnv, locale: Locale, io: Io): number {
  const store = openExistingStore(env, locale, io);
  if (!store) {
    return 0;
  }
  try {
    const { events } = store.rebuild();
    io.out(translate(locale, "cli.rebuildDone", { count: String(events) }));
    return 0;
  } finally {
    store.close();
  }
}

/** Runs the CLI and returns the process exit code. */
export function run(argv: readonly string[], io: Io, env: NodeJS.ProcessEnv = process.env): number {
  const locale = detectLocale(env);
  const [first] = argv;

  if (first === undefined || first === "--help" || first === "-h") {
    io.out(help(locale));
    return 0;
  }
  if (first === "--version" || first === "-v") {
    io.out(pkg.version);
    return 0;
  }
  if (first === "verify") {
    return verify(env, locale, io);
  }
  if (first === "rebuild") {
    return rebuild(env, locale, io);
  }
  if ((COMMANDS as readonly string[]).includes(first)) {
    io.err(translate(locale, "cli.notImplemented", { command: first }));
    return 1;
  }
  io.err(translate(locale, "cli.unknownCommand", { command: first }));
  return 2;
}
