import { detectLocale, type Locale, translate } from "@hat/i18n";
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
  if ((COMMANDS as readonly string[]).includes(first)) {
    io.err(translate(locale, "cli.notImplemented", { command: first }));
    return 1;
  }
  io.err(translate(locale, "cli.unknownCommand", { command: first }));
  return 2;
}
