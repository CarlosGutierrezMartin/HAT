import type { HatEventDraft } from "@hat/core";

/**
 * OTLP/HTTP JSON receiver helpers (ADR 0017). Only allow-listed usage
 * attributes are kept; identity attributes (e-mail, account, organization) and
 * any content are never read. Integers may arrive as JSON numbers or, as the
 * OTLP JSON mapping allows for 64-bit values, as strings.
 */
type AnyValue = {
  stringValue?: string;
  intValue?: string | number;
  doubleValue?: number;
  boolValue?: boolean;
};
type KeyValue = { key: string; value?: AnyValue };

function attrs(list: KeyValue[] | undefined): Map<string, AnyValue> {
  return new Map((list ?? []).map((kv) => [kv.key, kv.value ?? {}]));
}

const text = (v: AnyValue | undefined) =>
  typeof v?.stringValue === "string" ? v.stringValue : undefined;

function int(v: AnyValue | undefined): number | undefined {
  const raw = v?.intValue ?? v?.doubleValue ?? v?.stringValue;
  const n = typeof raw === "string" ? Number(raw) : raw;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
}

function isoFromNanos(nanos: string | number | undefined, fallback: string): string {
  const n = typeof nanos === "string" ? Number(nanos) : nanos;
  return typeof n === "number" && n > 0 ? new Date(Math.floor(n / 1e6)).toISOString() : fallback;
}

export interface UsageContext {
  newId: () => string;
  now: () => Date;
  /** Resolves the project of a known run, or of a repository URL reported in telemetry. */
  projectFor: (runId: string, repositoryUrl: string | undefined) => string;
}

type OtlpLogs = {
  resourceLogs?: {
    resource?: { attributes?: KeyValue[] };
    scopeLogs?: {
      logRecords?: { timeUnixNano?: string | number; attributes?: KeyValue[]; body?: AnyValue }[];
    }[];
  }[];
};

/** Claude Code: `claude_code.api_request` log events (spike S4, real fixture). */
export function usageFromLogs(body: unknown, ctx: UsageContext): HatEventDraft[] {
  const drafts: HatEventDraft[] = [];
  for (const rl of (body as OtlpLogs)?.resourceLogs ?? []) {
    const resource = attrs(rl.resource?.attributes);
    const version = text(resource.get("service.version"));
    for (const sl of rl.scopeLogs ?? []) {
      for (const record of sl.logRecords ?? []) {
        const a = attrs(record.attributes);
        const name = text(a.get("event.name")) ?? text(record.body);
        if (name !== "api_request" && name !== "claude_code.api_request") continue;
        const runId = text(a.get("session.id"));
        const inputTokens = int(a.get("input_tokens"));
        const outputTokens = int(a.get("output_tokens"));
        if (!runId || inputTokens === undefined || outputTokens === undefined) continue;
        const occurredAt =
          text(a.get("event.timestamp")) ??
          isoFromNanos(record.timeUnixNano, ctx.now().toISOString());
        drafts.push(
          usageDraft(
            ctx,
            "claude-code",
            runId,
            occurredAt,
            version,
            text(a.get("vcs.repository.url.full")),
            {
              model: text(a.get("model")),
              promptId: text(a.get("prompt.id")),
              requestId: text(a.get("request_id")),
              inputTokens,
              outputTokens,
              cacheReadTokens: int(a.get("cache_read_tokens")),
              cacheCreationTokens: int(a.get("cache_creation_tokens")),
              durationMs: int(a.get("duration_ms")),
              agentEstimatedCostMicros: int(a.get("cost_usd_micros")),
            },
          ),
        );
      }
    }
  }
  return drafts;
}

type OtlpTraces = {
  resourceSpans?: {
    resource?: { attributes?: KeyValue[] };
    scopeSpans?: { spans?: { endTimeUnixNano?: string | number; attributes?: KeyValue[] }[] }[];
  }[];
};

/**
 * Codex: spans with OpenTelemetry GenAI usage attributes (spike S4, source).
 * Best effort: the run is linked through `conversation.id`, which is not yet
 * confirmed to equal the hook `session_id`.
 */
export function usageFromTraces(body: unknown, ctx: UsageContext): HatEventDraft[] {
  const drafts: HatEventDraft[] = [];
  for (const rs of (body as OtlpTraces)?.resourceSpans ?? []) {
    const resource = attrs(rs.resource?.attributes);
    const version = text(resource.get("service.version"));
    for (const ss of rs.scopeSpans ?? []) {
      for (const span of ss.spans ?? []) {
        const a = attrs(span.attributes);
        const inputTokens = int(a.get("gen_ai.usage.input_tokens"));
        const outputTokens = int(a.get("gen_ai.usage.output_tokens"));
        const runId = text(a.get("conversation.id")) ?? text(resource.get("conversation.id"));
        if (!runId || inputTokens === undefined || outputTokens === undefined) continue;
        drafts.push(
          usageDraft(
            ctx,
            "codex",
            runId,
            isoFromNanos(span.endTimeUnixNano, ctx.now().toISOString()),
            version,
            undefined,
            {
              model: text(a.get("gen_ai.request.model")) ?? text(a.get("model")),
              inputTokens,
              outputTokens,
              cacheReadTokens: int(a.get("gen_ai.usage.cache_read.input_tokens")),
              cacheCreationTokens: int(a.get("gen_ai.usage.cache_write.input_tokens")),
              reasoningTokens: int(a.get("codex.usage.reasoning_output_tokens")),
            },
          ),
        );
      }
    }
  }
  return drafts;
}

function usageDraft(
  ctx: UsageContext,
  source: "claude-code" | "codex",
  runId: string,
  occurredAt: string,
  version: string | undefined,
  repositoryUrl: string | undefined,
  payload: Record<string, unknown>,
): HatEventDraft {
  return {
    id: ctx.newId(),
    schemaVersion: 1,
    occurredAt,
    source,
    ...(version ? { sourceVersion: version } : {}),
    projectId: ctx.projectFor(runId, repositoryUrl),
    runId,
    capture: "otel",
    type: "usage.reported",
    payload: Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined)),
  } as HatEventDraft;
}
