import { runHook } from "@hat/capture";
import { doctor } from "./commands/doctor.ts";
import { fixtures } from "./commands/fixtures.ts";
import { importSessions } from "./commands/import.ts";
import { init, uninstall } from "./commands/install.ts";
import { writeReport } from "./commands/report.ts";
import { exportEvents, rebuild, start, status, stop, verify } from "./commands/server.ts";
import { service } from "./commands/service.ts";
import { setup } from "./commands/setup.ts";
import { type CliContext, createContext, type Io, parseArgs } from "./context.ts";

export const COMMANDS = [
  "setup",
  "init",
  "import",
  "start",
  "stop",
  "service",
  "status",
  "doctor",
  "verify",
  "export",
  "uninstall",
] as const;
export type Command = (typeof COMMANDS)[number];

/** Development and plumbing commands, not listed in help. */
export const INTERNAL_COMMANDS = ["rebuild", "hook", "fixtures"] as const;

export type { Io };

function help(ctx: CliContext): string {
  const pad = Math.max(...COMMANDS.map((c) => c.length), "--version".length) + 2;
  return [
    `${ctx.t("app.name")}: ${ctx.t("app.fullName")} v${ctx.version}`,
    "",
    ctx.t("cli.usage"),
    "",
    ctx.t("cli.commandsHeading"),
    ...COMMANDS.map((c) => `  ${c.padEnd(pad)}${ctx.t(`cli.commands.${c}`)}`),
    "",
    ctx.t("cli.optionsHeading"),
    `  ${"--help".padEnd(pad)}${ctx.t("cli.options.help")}`,
    `  ${"--version".padEnd(pad)}${ctx.t("cli.options.version")}`,
    "",
    ctx.t("cli.helpDetails"),
  ].join("\n");
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/** Runs the CLI and returns the process exit code. */
export async function run(
  argv: readonly string[],
  io: Io,
  env: NodeJS.ProcessEnv = process.env,
  overrides: Partial<CliContext> = {},
): Promise<number> {
  const ctx = createContext(io, env, overrides);
  const args = parseArgs(argv);
  if (args.flags.version === true && !args.command) {
    io.out(ctx.version);
    return 0;
  }
  if (!args.command || args.flags.help === true) {
    io.out(help(ctx));
    return 0;
  }
  switch (args.command) {
    case "setup":
      return setup(ctx, args);
    case "init": {
      // Bare `hat init` in a terminal gets the guided installer; flags keep the scriptable path.
      const scripted = ["agent", "scope", "mode", "dry-run", "yes", "plain"].some(
        (f) => args.flags[f] !== undefined,
      );
      return ctx.isTTY && !scripted ? setup(ctx, args) : init(ctx, args);
    }
    case "uninstall":
      return uninstall(ctx, args);
    case "import":
      return importSessions(ctx, args);
    case "start":
      return start(ctx, args);
    case "stop":
      return stop(ctx);
    case "service":
      return service(ctx, args);
    case "status":
      return status(ctx);
    case "doctor":
      if (args.flags.report !== undefined) {
        const file = typeof args.flags.report === "string" ? args.flags.report : "hat-report.md";
        return writeReport(ctx, file);
      }
      return doctor(ctx);
    case "verify":
      return verify(ctx);
    case "export":
      return exportEvents(ctx, args);
    case "rebuild":
      return rebuild(ctx);
    case "fixtures":
      return fixtures(ctx, args);
    case "hook":
      // `hat hook <agent> <event>`: same runtime as ~/.hat/bin/hook.cjs, slower to start.
      await runHook(args.positionals[0] ?? "", args.positionals[1] ?? "", {
        env,
        stdin: await readStdin(),
      });
      return 0;
    default:
      io.err(ctx.t("cli.unknownCommand", { command: args.command }));
      return 2;
  }
}
