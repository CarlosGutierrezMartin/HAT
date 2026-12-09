import type { HatEventDraft } from "@hat/core";
import { baseDraft, type CaptureContext, portablePath } from "@hat/core/adapter";
import { sha256Hex } from "@hat/core/sha256";
import {
  countUnknown,
  emptyStats,
  type ImportedSession,
  importContext,
  isoTimestamp,
  jsonLines,
  type TranscriptOptions,
  type TranscriptStats,
} from "@hat/core/transcript";

/**
 * Importer for Claude Code session transcripts (`~/.claude/projects/<dir>/<session>.jsonl`).
 *
 * The format is not a documented API (brief v2 §13). This parser follows the
 * records observed in Claude Code 2.1.317 to 2.1.340, kept as anonymized
 * fixtures in `fixtures/claude-code/transcripts/`. Bump the version whenever
 * the mapping changes, and add a fixture for the agent version that needed it.
 */
export const CLAUDE_TRANSCRIPT_PARSER_VERSION = "2";

/** Record types that carry nothing HAT maps today. Anything else is counted as unknown. */
const IGNORED_TYPES = new Set([
  "summary",
  "session-owner",
  "queue-operation",
  "last-prompt",
  "file-history-snapshot",
  "file-history-delta",
  "atis-latch",
  "api-request-shape",
  "api-request-blob",
  "api-request",
  "tools-used",
  "cost-state",
  "mode",
  "permission-mode",
  "ai-title",
  "custom-title",
  "derived-from",
  "data-flow-incomplete",
  "data-flow-records",
  "denial-counts",
]);

/**
 * `system` subtypes seen in real transcripts that HAT does not map.
 * `api_error` is a model request that Claude Code retries (`source:
 * "request_retry"`); the turn goes on, so it is not a turn failure.
 */
const IGNORED_SYSTEM = new Set([
  "stop_hook_summary",
  "turn_duration",
  "informational",
  "api_error",
]);

/** Prompts Claude Code writes on the user's behalf for local slash commands. */
const LOCAL_COMMAND = /^<(local-command-stdout|local-command-caveat|local-command-stderr)>/;

type Rec = Record<string, unknown>;
type Draft = HatEventDraft;

const isRec = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
const s = (r: Rec | undefined, k: string): string | undefined =>
  typeof r?.[k] === "string" ? (r[k] as string) : undefined;
const n = (r: Rec | undefined, k: string): number | undefined => {
  const v = r?.[k];
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined;
};
const blocks = (content: unknown): Rec[] => (Array.isArray(content) ? content.filter(isRec) : []);
const textOf = (content: unknown): string | undefined => {
  if (typeof content === "string") return content;
  const texts = blocks(content)
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string);
  return texts.length > 0 ? texts.join("\n") : undefined;
};
const compact = <T extends Rec>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export interface ClaudeSubagentFile {
  /** From the file name `agent-<id>.jsonl`. */
  agentId: string;
  /** Contents of `agent-<id>.meta.json`, if present. */
  meta?: unknown;
  text: string;
}

interface Pending {
  key: string;
  occurredAt: string;
  build: (ctx: CaptureContext) => Draft;
}

/**
 * Parses one main-session transcript (and, optionally, its subagent files)
 * into HAT drafts. Returns null when the file holds no session (no session
 * ID or no timestamp). Never throws on unexpected records.
 */
export function parseClaudeTranscript(
  text: string,
  options: TranscriptOptions,
  subagents: readonly ClaudeSubagentFile[] = [],
): ImportedSession | null {
  const stats: TranscriptStats = emptyStats();
  const pending: Pending[] = [];
  const toolNames = new Map<string, string>();
  /** Last record of each assistant message (Claude Code writes one record per content block). */
  const messages = new Map<
    string,
    { at: string; model?: string; requestId?: string; usage?: Rec; stop?: string; text: string[] }
  >();
  let runId: string | undefined;
  let version: string | undefined;
  let cwd: string | undefined;
  let branch: string | undefined;
  let startedAt: string | undefined;
  let model: string | undefined;
  let permissionMode: string | undefined;

  for (const r of jsonLines(text, stats)) {
    const type = s(r, "type") ?? "";
    runId ??= s(r, "sessionId");
    const at = isoTimestamp(r.timestamp);
    if (at && (!startedAt || at < startedAt)) startedAt = at;
    version = s(r, "version") ?? version;
    cwd ??= s(r, "cwd");
    branch = s(r, "gitBranch") ?? branch;
    if (IGNORED_TYPES.has(type)) continue;
    if (r.isSidechain === true) continue; // Subagent records, read from their own files.

    switch (type) {
      case "user": {
        permissionMode ??= s(r, "permissionMode");
        const message = isRec(r.message) ? r.message : undefined;
        const content = message?.content;
        if (!at) break;
        const results = blocks(content).filter((b) => b.type === "tool_result");
        for (const b of results) {
          const id = s(b, "tool_use_id");
          if (!id) continue;
          const toolName = toolNames.get(id) ?? "unknown";
          if (b.is_error === true) {
            const error =
              textOf(b.content) ?? (typeof b.content === "string" ? b.content : undefined);
            pending.push({
              key: `result:${id}`,
              occurredAt: at,
              build: (ctx) =>
                draft(ctx, runId, "tool.failed", {
                  toolUseId: id,
                  toolName,
                  isInterrupt: error?.includes("interrupted by user") ? true : undefined,
                  error,
                }),
            });
          } else {
            const output = r.toolUseResult ?? b.content;
            pending.push({
              key: `result:${id}`,
              occurredAt: at,
              build: (ctx) =>
                draft(ctx, runId, "tool.completed", { toolUseId: id, toolName, output }),
            });
          }
        }
        if (results.length > 0 || r.isMeta === true || r.toolUseResult !== undefined) break;
        if (s(r, "sourceToolUseID")) break;
        // Turns Claude Code starts itself (task notifications, relays) are not prompts.
        if (s(r, "promptSource") === "system") break;
        const prompt = textOf(content);
        if (!prompt || LOCAL_COMMAND.test(prompt)) break;
        const key = s(r, "uuid") ?? `prompt:${at}`;
        const promptId = s(r, "promptId");
        pending.push({
          key,
          occurredAt: at,
          build: (ctx) =>
            draft(ctx, runId, "prompt.submitted", {
              promptId,
              prompt,
              promptLength: prompt.length,
            }),
        });
        break;
      }
      case "assistant": {
        const message = isRec(r.message) ? r.message : undefined;
        if (!message || !at) break;
        const msgModel = s(message, "model");
        if (msgModel && msgModel !== "<synthetic>") model ??= msgModel;
        for (const b of blocks(message.content)) {
          if (b.type !== "tool_use") continue;
          const id = s(b, "id");
          const name = s(b, "name") ?? "unknown";
          if (!id) continue;
          toolNames.set(id, name);
          pending.push({
            key: `tool:${id}`,
            occurredAt: at,
            build: (ctx) =>
              draft(ctx, runId, "tool.started", { toolUseId: id, toolName: name, input: b.input }),
          });
        }
        const id = s(message, "id");
        if (!id) break;
        const entry = messages.get(id) ?? { at, text: [] };
        entry.at = at;
        if (msgModel) entry.model = msgModel;
        const requestId = s(r, "requestId");
        if (requestId) entry.requestId = requestId;
        if (isRec(message.usage)) entry.usage = message.usage;
        const stop = s(message, "stop_reason");
        if (stop) entry.stop = stop;
        const t = textOf(message.content);
        if (t) entry.text.push(t);
        messages.set(id, entry);
        break;
      }
      case "attachment": {
        const attachment = isRec(r.attachment) ? r.attachment : undefined;
        const kind = s(attachment, "type");
        if (kind !== "instructions") break; // Other attachments are context, not harness.
        const files = blocks(attachment?.files);
        if (!at || files.length === 0) break;
        pending.push({
          key: s(r, "uuid") ?? `instructions:${at}`,
          occurredAt: at,
          build: (ctx) =>
            draft(ctx, runId, "instructions.loaded", {
              files: files
                .filter((f) => typeof f.path === "string")
                .slice(0, 500)
                .map((f) => {
                  const content = s(f, "content");
                  return compact({
                    path: portablePath(f.path as string, ctx),
                    memoryType: s(f, "type")?.slice(0, 500),
                    sha256: content === undefined ? undefined : sha256Hex(content),
                    size:
                      content === undefined ? undefined : new TextEncoder().encode(content).length,
                  });
                }),
            }),
        });
        break;
      }
      case "system": {
        const subtype = s(r, "subtype") ?? "";
        if (subtype === "compact_boundary" && at) {
          // Seen from Claude Code 2.1.335: one record per compaction.
          const trigger = s(isRec(r.compactMetadata) ? r.compactMetadata : undefined, "trigger");
          pending.push({
            key: s(r, "uuid") ?? `compact:${at}`,
            occurredAt: at,
            build: (ctx) =>
              draft(ctx, runId, "context.compacted", {
                trigger: trigger === "auto" || trigger === "manual" ? trigger : undefined,
              }),
          });
        } else if (!IGNORED_SYSTEM.has(subtype)) countUnknown(stats, `system:${subtype}`);
        break;
      }
      default:
        countUnknown(stats, type);
    }
  }

  if (!runId || !startedAt) return null;
  const sessionRun = runId;

  for (const [id, m] of messages) {
    const usage = m.usage;
    if (usage && m.model !== "<synthetic>") {
      const input = n(usage, "input_tokens");
      const output = n(usage, "output_tokens");
      if (input !== undefined && output !== undefined) {
        const details = isRec(usage.output_tokens_details)
          ? usage.output_tokens_details
          : undefined;
        pending.push({
          key: `usage:${id}`,
          occurredAt: m.at,
          build: (ctx) =>
            draft(ctx, sessionRun, "usage.reported", {
              model: m.model,
              requestId: m.requestId,
              inputTokens: input,
              outputTokens: output,
              cacheReadTokens: n(usage, "cache_read_input_tokens"),
              cacheCreationTokens: n(usage, "cache_creation_input_tokens"),
              reasoningTokens: n(details, "thinking_tokens"),
            }),
        });
      }
    }
    if (m.stop === "end_turn") {
      const message = m.text.length > 0 ? m.text.join("\n") : undefined;
      pending.push({
        key: `turn:${id}`,
        occurredAt: m.at,
        build: (ctx) => draft(ctx, sessionRun, "turn.stopped", { message }),
      });
    }
  }

  for (const sub of subagents) {
    const subStats = emptyStats();
    let first: string | undefined;
    let last: string | undefined;
    for (const r of jsonLines(sub.text, subStats)) {
      const at = isoTimestamp(r.timestamp);
      if (!at) continue;
      if (!first || at < first) first = at;
      if (!last || at > last) last = at;
    }
    stats.malformed += subStats.malformed;
    if (!first || !last) continue;
    const meta = isRec(sub.meta) ? sub.meta : undefined;
    const agentType = s(meta, "agentType")?.slice(0, 200);
    const stopAt = last;
    pending.push({
      key: `subagent:${sub.agentId}:start`,
      occurredAt: first,
      build: (ctx) =>
        draft(ctx, sessionRun, "subagent.started", { agentId: sub.agentId, agentType }),
    });
    if (meta?.finished !== false) {
      pending.push({
        key: `subagent:${sub.agentId}:stop`,
        occurredAt: stopAt,
        build: (ctx) =>
          draft(ctx, sessionRun, "subagent.stopped", { agentId: sub.agentId, agentType }),
      });
    }
  }

  const project = options.resolveProject(cwd);
  const git = branch && branch !== "HEAD" ? { branch } : undefined;
  const ctxFor = (key: string, occurredAt: string) =>
    importContext("claude-code", sessionRun, key, occurredAt, project, options, {
      agentVersion: version,
      git,
    });

  const started = ctxFor("session", startedAt);
  const drafts: Draft[] = [
    draft(started, sessionRun, "session.started", {
      model,
      permissionMode,
      cwd,
      projectName: project.projectName,
    }),
  ];
  for (const p of pending.sort((a, b) =>
    a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0,
  )) {
    drafts.push(p.build(ctxFor(p.key, p.occurredAt)));
  }
  return {
    agent: "claude-code",
    runId: sessionRun,
    ...(version ? { agentVersion: version } : {}),
    parserVersion: CLAUDE_TRANSCRIPT_PARSER_VERSION,
    drafts,
    stats,
  };
}

function draft<T extends Draft["type"]>(
  ctx: CaptureContext,
  runId: string | undefined,
  type: T,
  payload: Extract<Draft, { type: T }>["payload"],
): Draft {
  return {
    ...baseDraft(ctx, "claude-code", runId),
    capture: "transcript",
    type,
    payload: compact(payload as Rec),
  } as Draft;
}
