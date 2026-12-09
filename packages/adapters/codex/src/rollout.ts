import type { HatEventDraft } from "@hat/core";
import { baseDraft, type CaptureContext } from "@hat/core/adapter";
import {
  countUnknown,
  emptyStats,
  type ImportedSession,
  importContext,
  isoTimestamp,
  jsonLines,
  type TranscriptOptions,
} from "@hat/core/transcript";

/**
 * Importer for Codex rollout files (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`).
 *
 * The format is not a documented API (brief v2 §13). This parser follows the
 * records observed in Codex CLI 0.107 to 0.167, kept as anonymized fixtures in
 * `fixtures/codex/rollouts/`. Bump the version whenever the mapping changes.
 */
export const CODEX_ROLLOUT_PARSER_VERSION = "2";

/** Top-level record types HAT does not map. */
const IGNORED_TYPES = new Set(["turn_context", "world_state"]);

/** `response_item` payload types HAT does not map. */
const IGNORED_ITEMS = new Set([
  "message",
  "reasoning",
  "web_search_call",
  "compaction",
  "tool_search_call",
  "tool_search_output",
]);

/** `event_msg` payload types HAT does not map (goals stay manual until their states are confirmed). */
const IGNORED_EVENTS = new Set([
  "task_started",
  "thread_settings_applied",
  "thread_goal_updated",
  "agent_message",
  "agent_reasoning",
  "user_message",
]);

type Rec = Record<string, unknown>;
type Draft = HatEventDraft;

const isRec = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
const s = (r: Rec | undefined, k: string): string | undefined =>
  typeof r?.[k] === "string" ? (r[k] as string) : undefined;
const n = (r: Rec | undefined, k: string): number | undefined => {
  const v = r?.[k];
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined;
};
const compact = <T extends Rec>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const textOf = (content: unknown): string | undefined => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  const texts = content
    .filter(isRec)
    .map((b) => s(b, "text"))
    .filter((t): t is string => t !== undefined);
  return texts.length > 0 ? texts.join("\n") : undefined;
};
/** Function-call arguments are a JSON string; keep the object when it parses. */
const parseArgs = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/**
 * Rollouts do not flag failed tool calls; the result text does. Observed in
 * Codex 0.107 to 0.167: `exec_command` output starts a line with "Process
 * exited with code N", `apply_patch` with "Exit code: N", the `exec` tool's
 * array output with "Script failed", and older JSON outputs carry
 * `metadata.exit_code`.
 */
const EXIT_LINE = /^(?:Process exited with code|Exit code:?)\s*(-?\d+)/m;
export function codexToolFailed(output: unknown): boolean {
  const text = typeof output === "string" ? output : textOf(output);
  if (text === undefined) return false;
  const exit = EXIT_LINE.exec(text);
  if (exit) return exit[1] !== "0";
  if (/^Script failed\b/.test(text)) return true;
  if (text.trimStart().startsWith("{")) {
    try {
      const meta = (JSON.parse(text) as { metadata?: { exit_code?: unknown } }).metadata;
      return typeof meta?.exit_code === "number" && meta.exit_code !== 0;
    } catch {
      return false;
    }
  }
  return false;
}

interface Pending {
  key: string;
  occurredAt: string;
  build: (ctx: CaptureContext, runId: string) => Draft;
}

/**
 * Parses one rollout file. A rollout of a subagent (its `session_meta` has a
 * `parent_thread_id`) becomes a `subagent.started`/`subagent.stopped` pair on
 * the parent's run instead of a run of its own. Returns null when the file
 * has no `session_meta`.
 */
export function parseCodexRollout(
  text: string,
  options: TranscriptOptions,
): ImportedSession | null {
  const stats = emptyStats();
  const pending: Pending[] = [];
  const toolNames = new Map<string, string>();
  let meta: Rec | undefined;
  let metaAt: string | undefined;
  let lastAt: string | undefined;
  let model: string | undefined;
  let userItems = 0;
  const fallbackPrompts: Pending[] = [];
  let hasUsageRecords = false;
  const tokenCounts: Pending[] = [];
  let lastTotal = -1;
  let line = 0;

  for (const r of jsonLines(text, stats)) {
    line++;
    const type = s(r, "type") ?? "";
    const p = isRec(r.payload) ? r.payload : undefined;
    const at = isoTimestamp(r.timestamp);
    if (at && (!lastAt || at > lastAt)) lastAt = at;
    const key = `${typeof r.ordinal === "number" ? r.ordinal : `l${line}`}`;
    if (IGNORED_TYPES.has(type)) {
      if (type === "turn_context") model ??= s(p, "model");
      continue;
    }
    if (!p || !at) {
      if (!p) countUnknown(stats, type);
      continue;
    }
    switch (type) {
      case "session_meta":
        meta ??= p;
        metaAt ??= isoTimestamp(p.timestamp) ?? at;
        break;
      case "token_usage_record": {
        hasUsageRecords = true;
        const usage = isRec(p.usage) ? p.usage : undefined;
        const input = n(usage, "input_tokens");
        const output = n(usage, "output_tokens");
        if (input === undefined || output === undefined) break;
        const requestId = s(p, "response_id");
        pending.push({
          key: `usage:${requestId ?? key}`,
          occurredAt: at,
          build: (ctx, runId) =>
            draft(ctx, runId, "usage.reported", {
              model,
              requestId,
              inputTokens: input,
              outputTokens: output,
              cacheReadTokens: n(usage, "cached_input_tokens"),
              cacheCreationTokens: n(usage, "cache_write_input_tokens"),
              reasoningTokens: n(usage, "reasoning_output_tokens"),
            }),
        });
        break;
      }
      case "compacted":
        pending.push({
          key: `compact:${key}`,
          occurredAt: at,
          build: (ctx, runId) => draft(ctx, runId, "context.compacted", {}),
        });
        break;
      case "response_item": {
        const item = s(p, "type") ?? "";
        if (item === "function_call" || item === "custom_tool_call") {
          const id = s(p, "call_id");
          const name = s(p, "name") ?? "unknown";
          if (!id) break;
          toolNames.set(id, name);
          const input = item === "function_call" ? parseArgs(p.arguments) : p.input;
          pending.push({
            key: `tool:${id}`,
            occurredAt: at,
            build: (ctx, runId) =>
              draft(ctx, runId, "tool.started", { toolUseId: id, toolName: name, input }),
          });
        } else if (item === "function_call_output" || item === "custom_tool_call_output") {
          const id = s(p, "call_id");
          if (!id) break;
          const toolName = toolNames.get(id) ?? "unknown";
          const output = typeof p.output === "string" ? p.output : (textOf(p.output) ?? p.output);
          const failed = codexToolFailed(p.output);
          pending.push({
            key: `result:${id}`,
            occurredAt: at,
            build: (ctx, runId) =>
              failed
                ? draft(ctx, runId, "tool.failed", {
                    toolUseId: id,
                    toolName,
                    error: typeof output === "string" ? output : undefined,
                  })
                : draft(ctx, runId, "tool.completed", { toolUseId: id, toolName, output }),
          });
        } else if (item === "message" && s(p, "role") === "user") {
          // Older rollouts: a typed prompt is tagged `user.text`; injected context is not.
          const meta = isRec(p.internal_chat_message_metadata_passthrough)
            ? p.internal_chat_message_metadata_passthrough
            : undefined;
          const kinds = Array.isArray(meta?.content_item_kinds) ? meta.content_item_kinds : [];
          const prompt = textOf(p.content);
          if (prompt && kinds.includes("user.text")) {
            const turnId = s(meta, "turn_id");
            fallbackPrompts.push({
              key: `prompt:${s(p, "id") ?? key}`,
              occurredAt: at,
              build: (ctx, runId) =>
                draft(ctx, runId, "prompt.submitted", {
                  turnId,
                  prompt,
                  promptLength: prompt.length,
                }),
            });
          }
        } else if (!IGNORED_ITEMS.has(item)) {
          countUnknown(stats, `response_item:${item}`);
        }
        break;
      }
      case "event_msg": {
        const event = s(p, "type") ?? "";
        if (event === "item_completed") {
          const item = isRec(p.item) ? p.item : undefined;
          if (s(item, "type") !== "UserMessage") break;
          const prompt = textOf(item?.content);
          if (!prompt) break;
          userItems++;
          const turnId = s(p, "turn_id");
          pending.push({
            key: `prompt:${s(item, "id") ?? key}:${turnId ?? ""}`,
            occurredAt: at,
            build: (ctx, runId) =>
              draft(ctx, runId, "prompt.submitted", {
                turnId,
                prompt,
                promptLength: prompt.length,
              }),
          });
        } else if (event === "task_complete") {
          const turnId = s(p, "turn_id");
          const message = s(p, "last_agent_message");
          pending.push({
            key: `turn:${turnId ?? key}`,
            occurredAt: at,
            build: (ctx, runId) => draft(ctx, runId, "turn.stopped", { turnId, message }),
          });
        } else if (event === "turn_aborted") {
          const turnId = s(p, "turn_id");
          pending.push({
            key: `aborted:${turnId ?? key}`,
            occurredAt: at,
            build: (ctx, runId) => draft(ctx, runId, "turn.interrupted", { turnId }),
          });
        } else if (event === "token_count") {
          // Before 0.153, rollouts had no `token_usage_record`: each response's usage is
          // `last_token_usage` on the `token_count` event where the running total grows.
          const info = isRec(p.info) ? p.info : undefined;
          const total = n(
            isRec(info?.total_token_usage) ? info.total_token_usage : undefined,
            "total_tokens",
          );
          const usage = isRec(info?.last_token_usage) ? info.last_token_usage : undefined;
          const input = n(usage, "input_tokens");
          const output = n(usage, "output_tokens");
          if (
            total === undefined ||
            total <= lastTotal ||
            input === undefined ||
            output === undefined
          )
            break;
          lastTotal = total;
          tokenCounts.push({
            key: `usage:${key}`,
            occurredAt: at,
            build: (ctx, runId) =>
              draft(ctx, runId, "usage.reported", {
                model,
                inputTokens: input,
                outputTokens: output,
                cacheReadTokens: n(usage, "cached_input_tokens"),
                cacheCreationTokens: n(usage, "cache_write_input_tokens"),
                reasoningTokens: n(usage, "reasoning_output_tokens"),
              }),
          });
        } else if (!IGNORED_EVENTS.has(event)) {
          countUnknown(stats, `event_msg:${event}`);
        }
        break;
      }
      default:
        countUnknown(stats, type);
    }
  }

  if (!meta || !metaAt) return null;
  if (userItems === 0) pending.push(...fallbackPrompts);
  if (!hasUsageRecords) pending.push(...tokenCounts);

  const threadId = s(meta, "id") ?? s(meta, "session_id");
  const parent = s(meta, "parent_thread_id");
  const runId = parent ? (s(meta, "session_id") ?? parent) : (s(meta, "session_id") ?? threadId);
  if (!runId || !threadId) return null;
  const version = s(meta, "cli_version");
  const gitMeta = isRec(meta.git) ? meta.git : undefined;
  const branch = s(gitMeta, "branch");
  const headSha = s(gitMeta, "commit_hash");
  const git = { ...(branch ? { branch } : {}), ...(headSha ? { headSha } : {}) };
  const cwd = s(meta, "cwd");
  const project = options.resolveProject(cwd);
  const ctxFor = (key: string, occurredAt: string) =>
    importContext("codex", runId, key, occurredAt, project, options, {
      agentVersion: version,
      git,
    });

  if (parent) {
    const source = meta.source;
    const sub = isRec(source) ? source.subagent : undefined;
    const agentType = (
      typeof sub === "string" ? sub : isRec(sub) ? s(sub, "other") : s(meta, "thread_source")
    )?.slice(0, 200);
    const drafts: Draft[] = [
      draft(ctxFor(`subagent:${threadId}:start`, metaAt), runId, "subagent.started", {
        agentId: threadId,
        agentType,
      }),
      draft(ctxFor(`subagent:${threadId}:stop`, lastAt ?? metaAt), runId, "subagent.stopped", {
        agentId: threadId,
        agentType,
      }),
    ];
    return {
      agent: "codex",
      runId,
      parentRunId: parent,
      ...(version ? { agentVersion: version } : {}),
      parserVersion: CODEX_ROLLOUT_PARSER_VERSION,
      drafts,
      stats,
    };
  }

  const started = ctxFor("session", metaAt);
  const drafts: Draft[] = [
    draft(started, runId, "session.started", { model, cwd, projectName: project.projectName }),
  ];
  pending.sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));
  for (const p of pending) drafts.push(p.build(ctxFor(p.key, p.occurredAt), runId));
  return {
    agent: "codex",
    runId,
    ...(version ? { agentVersion: version } : {}),
    parserVersion: CODEX_ROLLOUT_PARSER_VERSION,
    drafts,
    stats,
  };
}

function draft<T extends Draft["type"]>(
  ctx: CaptureContext,
  runId: string,
  type: T,
  payload: Extract<Draft, { type: T }>["payload"],
): Draft {
  return {
    ...baseDraft(ctx, "codex", runId),
    capture: "transcript",
    type,
    payload: compact(payload as Rec),
  } as Draft;
}
