import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homePath } from "@hat/core/home";
import type { CliContext, Io, ParsedArgs } from "../context.ts";

/**
 * `hat service install|uninstall` (ADR 0021): starts the HAT server when the
 * user logs in. One per-user unit per platform, recorded in
 * `~/.hat/service.json` so uninstall reverts exactly what install did.
 */

export interface ServicePlan {
  platform: NodeJS.Platform;
  files: { path: string; content: string }[];
  /** Commands run after the files are written. */
  enable: string[][];
  /** Commands run before the files are removed. */
  disable: string[][];
  /** Commands run after the files are removed. */
  afterRemove: string[][];
  /** i18n keys of notes to print after installing. */
  notes: string[];
}

export const LAUNCHD_LABEL = "hat-tool.server";
export const SYSTEMD_UNIT = "hat.service";
export const WINDOWS_RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
export const WINDOWS_RUN_VALUE = "HAT";

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const systemdQuote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** Builds the platform's plan. Pure: no I/O. */
export function servicePlan(ctx: CliContext, uid = process.getuid?.() ?? 0): ServicePlan | null {
  const bin = join(ctx.distDir, "bin.js");
  const argv = [ctx.nodePath, bin, "start", "--foreground", "--no-open"];
  const customHome = ctx.env.HAT_HOME?.trim() ? ctx.home : undefined;
  const logFile = join(homePath(ctx.home, "logs"), "server.log");

  if (ctx.platform === "darwin") {
    const path = join(ctx.userHome, "Library", "LaunchAgents", `${LAUNCHD_LABEL}.plist`);
    const env = customHome
      ? `  <key>EnvironmentVariables</key>\n  <dict>\n    <key>HAT_HOME</key>\n    <string>${xml(customHome)}</string>\n  </dict>\n`
      : "";
    const content = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      "<dict>",
      "  <key>Label</key>",
      `  <string>${LAUNCHD_LABEL}</string>`,
      "  <key>ProgramArguments</key>",
      "  <array>",
      ...argv.map((a) => `    <string>${xml(a)}</string>`),
      "  </array>",
      `${env}  <key>RunAtLoad</key>`,
      "  <true/>",
      "  <key>KeepAlive</key>",
      "  <dict>",
      "    <key>SuccessfulExit</key>",
      "    <false/>",
      "  </dict>",
      "  <key>StandardOutPath</key>",
      `  <string>${xml(logFile)}</string>`,
      "  <key>StandardErrorPath</key>",
      `  <string>${xml(logFile)}</string>`,
      "</dict>",
      "</plist>",
      "",
    ].join("\n");
    return {
      platform: "darwin",
      files: [{ path, content }],
      enable: [["launchctl", "bootstrap", `gui/${uid}`, path]],
      disable: [["launchctl", "bootout", `gui/${uid}`, path]],
      afterRemove: [],
      notes: [],
    };
  }

  if (ctx.platform === "linux") {
    const configHome = ctx.env.XDG_CONFIG_HOME?.trim() || join(ctx.userHome, ".config");
    const path = join(configHome, "systemd", "user", SYSTEMD_UNIT);
    const content = [
      "[Unit]",
      "Description=HAT local observer server",
      "",
      "[Service]",
      `ExecStart=${argv.map(systemdQuote).join(" ")}`,
      ...(customHome ? [`Environment=${systemdQuote(`HAT_HOME=${customHome}`)}`] : []),
      "Restart=on-failure",
      "",
      "[Install]",
      "WantedBy=default.target",
      "",
    ].join("\n");
    return {
      platform: "linux",
      files: [{ path, content }],
      enable: [
        ["systemctl", "--user", "daemon-reload"],
        ["systemctl", "--user", "enable", "--now", SYSTEMD_UNIT],
      ],
      disable: [["systemctl", "--user", "disable", "--now", SYSTEMD_UNIT]],
      afterRemove: [["systemctl", "--user", "daemon-reload"]],
      notes: [],
    };
  }

  if (ctx.platform === "win32") {
    // The per-user Run key needs no administrator rights. `--background`
    // detaches the server so no console window stays open.
    const command = [ctx.nodePath, bin]
      .map((a) => `"${a}"`)
      .concat(["start", "--background", "--no-open"])
      .join(" ");
    return {
      platform: "win32",
      files: [],
      enable: [
        [
          "reg",
          "add",
          WINDOWS_RUN_KEY,
          "/v",
          WINDOWS_RUN_VALUE,
          "/t",
          "REG_SZ",
          "/d",
          command,
          "/f",
        ],
      ],
      disable: [["reg", "delete", WINDOWS_RUN_KEY, "/v", WINDOWS_RUN_VALUE, "/f"]],
      afterRemove: [],
      notes: customHome ? ["cli.service.windowsHome"] : [],
    };
  }
  return null;
}

type ServiceRecord = Omit<ServicePlan, "files" | "notes"> & { files: string[] };

export function readServiceRecord(home: string): ServiceRecord | null {
  try {
    return JSON.parse(readFileSync(homePath(home, "service"), "utf8")) as ServiceRecord;
  } catch {
    return null;
  }
}

function runAll(ctx: CliContext, commands: string[][]): string | null {
  for (const argv of commands) {
    const result = ctx.run(argv, ctx.cwd);
    if (result.status !== 0) {
      return ctx.t("cli.service.commandFailed", {
        command: argv.join(" "),
        output: (result.stderr || result.stdout).trim(),
      });
    }
  }
  return null;
}

export async function service(ctx: CliContext, args: ParsedArgs): Promise<number> {
  const action = args.positionals[0];
  if (action === "install") return installService(ctx, args.flags["dry-run"] === true);
  if (action === "uninstall") return uninstall(ctx, args.flags["dry-run"] === true);
  ctx.io.err(ctx.t("cli.service.usage"));
  return 2;
}

/** Installs the login service; `io` lets `hat setup` capture the messages. */
export function installService(ctx: CliContext, dryRun = false, io: Io = ctx.io): number {
  if (readServiceRecord(ctx.home)) {
    io.out(ctx.t("cli.service.already"));
    return 0;
  }
  const plan = servicePlan(ctx);
  if (!plan) {
    io.err(ctx.t("cli.service.unsupported", { platform: ctx.platform }));
    return 1;
  }
  if (!existsSync(join(ctx.distDir, "bin.js"))) {
    io.err(ctx.t("cli.service.noBin", { path: join(ctx.distDir, "bin.js") }));
    return 1;
  }
  for (const file of plan.files) {
    if (existsSync(file.path)) {
      io.err(ctx.t("cli.service.exists", { path: file.path }));
      return 1;
    }
  }
  if (dryRun) {
    for (const file of plan.files) io.out(`--- ${file.path}\n${file.content}`);
    for (const argv of plan.enable) io.out(`$ ${argv.join(" ")}`);
    io.out(ctx.t("cli.init.dryRun"));
    return 0;
  }
  mkdirSync(homePath(ctx.home, "logs"), { recursive: true });
  for (const file of plan.files) {
    mkdirSync(dirname(file.path), { recursive: true });
    writeFileSync(file.path, file.content, { flag: "wx" });
  }
  const failure = runAll(ctx, plan.enable);
  if (failure) {
    for (const file of plan.files) rmSync(file.path, { force: true });
    io.err(failure);
    return 1;
  }
  const record: ServiceRecord = {
    platform: plan.platform,
    files: plan.files.map((f) => f.path),
    enable: plan.enable,
    disable: plan.disable,
    afterRemove: plan.afterRemove,
  };
  mkdirSync(ctx.home, { recursive: true });
  writeFileSync(homePath(ctx.home, "service"), `${JSON.stringify(record, null, 2)}\n`);
  // launchd (RunAtLoad) and systemd (--now) start it right away; the Run key only at login.
  io.out(ctx.t(plan.platform === "win32" ? "cli.service.installedLater" : "cli.service.installed"));
  for (const note of plan.notes) io.out(`  • ${ctx.t(note, { path: ctx.home })}`);
  return 0;
}

function uninstall(ctx: CliContext, dryRun: boolean): number {
  const record = readServiceRecord(ctx.home);
  if (!record) {
    ctx.io.out(ctx.t("cli.service.notInstalled"));
    return 0;
  }
  if (dryRun) {
    for (const argv of record.disable) ctx.io.out(`$ ${argv.join(" ")}`);
    for (const path of record.files) ctx.io.out(`- ${path}`);
    for (const argv of record.afterRemove) ctx.io.out(`$ ${argv.join(" ")}`);
    ctx.io.out(ctx.t("cli.init.dryRun"));
    return 0;
  }
  // A unit that is already stopped or missing must not block the removal.
  const failure = runAll(ctx, record.disable);
  if (failure) ctx.io.err(failure);
  for (const path of record.files) rmSync(path, { force: true });
  runAll(ctx, record.afterRemove);
  rmSync(homePath(ctx.home, "service"), { force: true });
  ctx.io.out(ctx.t("cli.service.removed"));
  return 0;
}
