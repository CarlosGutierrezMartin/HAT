import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { homePath } from "@hat/core/home";
import { redactString } from "@hat/core/redact";
import type { CliContext } from "../context.ts";
import { tildify } from "../ui/theme.ts";
import { runChecks } from "./doctor.ts";
import { readManifest } from "./install.ts";
import { readServerFile } from "./server.ts";
import { readServiceRecord } from "./service.ts";

const LOG_LINES = 60;

/** Redacts secrets and shortens home paths, so the report is safe to share. */
function scrub(ctx: CliContext, text: string): string {
  // Logs are JSON lines, where Windows paths appear with escaped backslashes.
  const escaped = JSON.stringify(ctx.userHome).slice(1, -1);
  return redactString(text.split(escaped).join("~").split(ctx.userHome).join("~")).value;
}

function version(ctx: CliContext, command: string): string {
  try {
    const r = ctx.run([command, "--version"], ctx.cwd);
    return r.status === 0 ? (r.stdout.trim().split("\n")[0] ?? "") : "-";
  } catch {
    return "-";
  }
}

/**
 * `hat doctor --report [file]`: one Markdown file with everything needed to
 * diagnose a problem (versions, install, checks, recent logs). No event
 * contents are included, secrets are redacted and home paths shortened.
 */
export async function writeReport(ctx: CliContext, file: string): Promise<number> {
  const checks = await runChecks(ctx);
  const manifest = readManifest(ctx.home);
  const service = readServiceRecord(ctx.home);
  const server = readServerFile(ctx.home);
  const lines = [
    `# HAT report`,
    "",
    `- HAT: ${ctx.version}`,
    `- OS: ${process.platform} ${process.arch}`,
    `- Node.js: ${process.versions.node}`,
    `- Claude Code: ${version(ctx, "claude")}`,
    `- Codex: ${version(ctx, "codex")}`,
    `- Locale: ${ctx.locale}`,
    `- Home: ${tildify(ctx.home, ctx.userHome)}`,
    `- Generated: ${new Date().toISOString()}`,
    "",
    "## Installation",
    "",
    ...(manifest.records.length === 0
      ? ["- (none)"]
      : manifest.records.map((r) => `- ${r.agent}: ${r.mode}, ${r.scope} scope`)),
    `- Login service: ${service ? service.platform : "no"}`,
    `- Server: ${server ? `port ${server.port}, since ${server.startedAt}` : "not running"}`,
    "",
    "## Checks",
    "",
    ...checks.map(([level, message]) => `- [${level}] ${message}`),
  ];
  let logFiles: string[] = [];
  try {
    logFiles = readdirSync(homePath(ctx.home, "logs"))
      .filter((f) => f.endsWith(".log"))
      .sort();
  } catch {
    // No logs yet.
  }
  for (const name of logFiles) {
    const text = readFileSync(join(homePath(ctx.home, "logs"), name), "utf8").trimEnd();
    const tail = text.split("\n").slice(-LOG_LINES).join("\n");
    lines.push("", `## logs/${name} (last ${LOG_LINES} lines)`, "", "```", tail, "```");
  }
  const target = resolve(ctx.cwd, file);
  writeFileSync(target, `${scrub(ctx, lines.join("\n"))}\n`);
  ctx.io.out(ctx.t("cli.doctor.reportWritten", { path: target }));
  return 0;
}
