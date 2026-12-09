import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  type ClaudeSubagentFile,
  parseClaudeTranscript,
} from "@hat/adapter-claude-code/transcript";
import { parseCodexRollout } from "@hat/adapter-codex/rollout";
import {
  detectProject,
  type GlobalConfig,
  loadProjectConfig,
  readJson,
  resolveCaptureLevel,
} from "@hat/capture";
import type { AgentId, CaptureLevel, HatEventDraft, IngestBatch } from "@hat/core";
import { applyCaptureLevel } from "@hat/core/capture";
import { homePath } from "@hat/core/home";
import { redact } from "@hat/core/redact";
import type { ImportedSession, ProjectRef, TranscriptOptions } from "@hat/core/transcript";
import { type CliContext, flag, type ParsedArgs } from "../context.ts";
import { health, readServerFile, readTokenFile, startBackground } from "./server.ts";

/**
 * `hat import` (brief v2 §13, ADR 0028): reads the session files Claude Code
 * and Codex already keep on disk and sends them to the server as imported
 * events. Re-running it is safe: event IDs are derived from the sessions, so
 * the store keeps each event once, and runs that hooks captured are skipped.
 */

export const DEFAULT_IMPORT_DAYS = 30;
const BATCH_SIZE = 500;
const SERVER_WAIT_MS = 10_000;

interface SessionFile {
  agent: AgentId;
  path: string;
  mtimeMs: number;
}

export interface ImportSummary {
  sessions: number;
  events: number;
  accepted: number;
  duplicates: number;
  skipped: number;
  rejected: number;
  malformed: number;
  unknown: Record<string, number>;
}

export type IngestPost = (batch: IngestBatch) => Promise<{
  accepted: number;
  duplicates: number;
  skipped: number;
  rejected: unknown[];
}>;

const claudeDir = (ctx: CliContext) => ctx.env.CLAUDE_CONFIG_DIR || join(ctx.userHome, ".claude");
const codexDir = (ctx: CliContext) => ctx.env.CODEX_HOME || join(ctx.userHome, ".codex");

function list(dir: string): import("node:fs").Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function mtime(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

/** Main sessions only: `projects/<dir>/<session>.jsonl`. Subagent files are read with their session. */
export function discoverClaude(ctx: CliContext): SessionFile[] {
  const projects = join(claudeDir(ctx), "projects");
  return list(projects)
    .filter((d) => d.isDirectory())
    .flatMap((d) =>
      list(join(projects, d.name))
        .filter((f) => f.isFile() && f.name.endsWith(".jsonl"))
        .map((f) => join(projects, d.name, f.name)),
    )
    .map((path) => ({ agent: "claude-code" as const, path, mtimeMs: mtime(path) }));
}

/** `sessions/YYYY/MM/DD/rollout-*.jsonl`. */
export function discoverCodex(ctx: CliContext): SessionFile[] {
  const out: SessionFile[] = [];
  const walk = (dir: string, depth: number) => {
    for (const entry of list(dir)) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && depth < 4) walk(path, depth + 1);
      else if (entry.isFile() && /^rollout-.*\.jsonl$/.test(entry.name)) {
        out.push({ agent: "codex", path, mtimeMs: mtime(path) });
      }
    }
  };
  walk(join(codexDir(ctx), "sessions"), 0);
  return out;
}

function claudeSubagents(sessionPath: string): ClaudeSubagentFile[] {
  const dir = join(sessionPath.replace(/\.jsonl$/, ""), "subagents");
  return list(dir)
    .filter((f) => f.isFile() && /^agent-.+\.jsonl$/.test(f.name))
    .flatMap((f) => {
      const agentId = f.name.replace(/^agent-/, "").replace(/\.jsonl$/, "");
      try {
        const text = readFileSync(join(dir, f.name), "utf8");
        const metaPath = join(dir, `agent-${agentId}.meta.json`);
        const meta: unknown = existsSync(metaPath)
          ? JSON.parse(readFileSync(metaPath, "utf8"))
          : undefined;
        return [{ agentId, text, ...(meta === undefined ? {} : { meta }) }];
      } catch {
        return [];
      }
    });
}

/** Maps working directories to projects, with the same IDs hooks use. */
function projectResolver(globalConfig: GlobalConfig | undefined) {
  const levels = new Map<string, CaptureLevel>();
  const cache = new Map<string, ProjectRef>();
  const resolve = (cwd: string | undefined): ProjectRef => {
    const key = cwd ?? "";
    const cached = cache.get(key);
    if (cached) return cached;
    const project = detectProject(cwd ?? "unknown-project");
    const config = existsSync(project.root) ? loadProjectConfig(project.root) : undefined;
    const ref: ProjectRef = {
      projectId: project.id,
      projectName: config?.name ?? project.name,
      projectRoot: project.root,
    };
    levels.set(project.id, resolveCaptureLevel(globalConfig, config));
    cache.set(key, ref);
    return ref;
  };
  return { resolve, levelOf: (projectId: string) => levels.get(projectId) };
}

function parseSince(value: string | undefined): number | undefined {
  if (value === undefined) return DEFAULT_IMPORT_DAYS;
  if (value === "all") return undefined;
  const days = Number.parseInt(value.replace(/d$/, ""), 10);
  return Number.isFinite(days) && days > 0 ? days : DEFAULT_IMPORT_DAYS;
}

/** Reads, parses and prepares every session; pure apart from file reads. */
export function collectSessions(
  ctx: CliContext,
  options: { agents: AgentId[]; sinceDays: number | undefined; now?: number },
): { sessions: ImportedSession[]; levelOf: (projectId: string) => CaptureLevel | undefined } {
  const globalConfig = readJson<GlobalConfig>(homePath(ctx.home, "config"));
  const projects = projectResolver(globalConfig);
  const cutoff =
    options.sinceDays === undefined
      ? 0
      : (options.now ?? Date.now()) - options.sinceDays * 86_400_000;
  const files = [
    ...(options.agents.includes("claude-code") ? discoverClaude(ctx) : []),
    ...(options.agents.includes("codex") ? discoverCodex(ctx) : []),
  ].filter((f) => f.mtimeMs >= cutoff);
  const transcriptOptions: TranscriptOptions = {
    captureLevel: resolveCaptureLevel(globalConfig, undefined),
    resolveProject: projects.resolve,
    homeDir: ctx.userHome,
  };
  const sessions: ImportedSession[] = [];
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(file.path, "utf8");
    } catch {
      continue;
    }
    const session =
      file.agent === "claude-code"
        ? parseClaudeTranscript(text, transcriptOptions, claudeSubagents(file.path))
        : parseCodexRollout(text, transcriptOptions);
    if (session && session.drafts.length > 0) sessions.push(session);
  }
  return { sessions, levelOf: projects.levelOf };
}

/** Same capture level and redaction as live capture (brief §13). */
export function prepareDrafts(
  session: ImportedSession,
  levelOf: (projectId: string) => CaptureLevel | undefined,
  fallback: CaptureLevel,
): HatEventDraft[] {
  return session.drafts.map((d) => {
    const level = levelOf(d.projectId) ?? fallback;
    return redact(applyCaptureLevel(d, level)).value;
  });
}

async function serverPost(ctx: CliContext): Promise<IngestPost | null> {
  if (!(await health(ctx.home))) {
    const quiet = { out: () => {}, err: () => {} };
    await startBackground(ctx, { command: "start", positionals: [], flags: {} }, quiet);
    const deadline = Date.now() + SERVER_WAIT_MS;
    while (!(await health(ctx.home)) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  const server = readServerFile(ctx.home);
  const token = readTokenFile(ctx.home);
  if (!server || !token || !(await health(ctx.home))) return null;
  return async (batch) => {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-hat-token": token },
      body: JSON.stringify(batch),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Awaited<ReturnType<IngestPost>>;
  };
}

export async function importSessions(
  ctx: CliContext,
  args: ParsedArgs,
  post?: IngestPost,
): Promise<number> {
  const agentFlag = flag(args, "agent");
  if (agentFlag && agentFlag !== "claude-code" && agentFlag !== "codex") {
    ctx.io.err(ctx.t("cli.import.badAgent", { agent: agentFlag }));
    return 2;
  }
  const agents: AgentId[] = agentFlag ? [agentFlag as AgentId] : ["claude-code", "codex"];
  const sinceDays = parseSince(flag(args, "since"));
  const { sessions, levelOf } = collectSessions(ctx, { agents, sinceDays });
  const summary: ImportSummary = {
    sessions: sessions.length,
    events: sessions.reduce((n, s) => n + s.drafts.length, 0),
    accepted: 0,
    duplicates: 0,
    skipped: 0,
    rejected: 0,
    malformed: sessions.reduce((n, s) => n + s.stats.malformed, 0),
    unknown: {},
  };
  for (const s of sessions) {
    for (const [kind, count] of Object.entries(s.stats.unknown)) {
      const key = `${s.agent} ${kind}`;
      summary.unknown[key] = (summary.unknown[key] ?? 0) + count;
    }
  }
  ctx.io.out(
    ctx.t("cli.import.found", {
      sessions: summary.sessions,
      events: summary.events,
      since:
        sinceDays === undefined
          ? ctx.t("cli.import.allTime")
          : ctx.t("cli.import.days", { count: sinceDays }),
    }),
  );
  if (args.flags["dry-run"] === true || summary.sessions === 0) {
    reportDrift(ctx, summary);
    return 0;
  }

  const send = post ?? (await serverPost(ctx));
  if (!send) {
    ctx.io.err(ctx.t("cli.import.noServer"));
    return 1;
  }
  const fallback = resolveCaptureLevel(
    readJson<GlobalConfig>(homePath(ctx.home, "config")),
    undefined,
  );
  // Parents before their subagents, oldest first, so runs start in order.
  const ordered = [...sessions].sort(
    (a, b) =>
      Number(Boolean(a.parentRunId)) - Number(Boolean(b.parentRunId)) ||
      (a.drafts[0]?.occurredAt ?? "").localeCompare(b.drafts[0]?.occurredAt ?? ""),
  );
  for (const session of ordered) {
    const drafts = prepareDrafts(session, levelOf, fallback);
    for (let i = 0; i < drafts.length; i += BATCH_SIZE) {
      const result = await send({ events: drafts.slice(i, i + BATCH_SIZE), mode: "import" });
      summary.accepted += result.accepted;
      summary.duplicates += result.duplicates;
      summary.skipped += result.skipped ?? 0;
      summary.rejected += result.rejected.length;
    }
  }
  ctx.io.out(
    ctx.t("cli.import.done", {
      accepted: summary.accepted,
      duplicates: summary.duplicates,
      skipped: summary.skipped,
    }),
  );
  if (summary.rejected > 0) ctx.io.err(ctx.t("cli.import.rejected", { count: summary.rejected }));
  reportDrift(ctx, summary);
  return summary.rejected > 0 ? 1 : 0;
}

/** Unknown records mean the agent changed its format: say so instead of hiding it. */
function reportDrift(ctx: CliContext, summary: ImportSummary): void {
  const kinds = Object.entries(summary.unknown).sort((a, b) => b[1] - a[1]);
  if (kinds.length === 0 && summary.malformed === 0) return;
  ctx.io.out(
    ctx.t("cli.import.drift", {
      kinds:
        kinds
          .slice(0, 5)
          .map(([k, n]) => `${k} (${n})`)
          .join(", ") || "-",
      malformed: summary.malformed,
    }),
  );
}
