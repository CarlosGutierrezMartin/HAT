import type { AgentId, CaptureLevel } from "./enums.ts";
import type { HatEventDraft } from "./schema.ts";

/** Git information that is cheap to read at capture time. */
export interface GitInfo {
  branch?: string;
  headSha?: string;
}

/** What an adapter needs to turn a native hook payload into HAT drafts. */
export interface CaptureContext {
  /** Capture timestamp (agents send none), UTC ISO 8601. */
  occurredAt: string;
  projectId: string;
  projectName?: string;
  git?: GitInfo;
  captureLevel: CaptureLevel;
  agentVersion?: string;
  /** Absolute project root, used to make captured paths relative. */
  projectRoot?: string;
  /** The user's home directory, used to write paths under it as `~/…`. */
  homeDir?: string;
  /** Generates event IDs (ULIDs). */
  newId: () => string;
}

/** Normalization half of the adapter contract (brief §18); importable by the hook bundle. */
export interface AgentNormalizer {
  id: AgentId;
  displayName: string;
  /** Native hook events HAT registers. */
  hookEvents: readonly string[];
  /** Default harness file patterns (`dir/**` or plain paths), relative to the project root. */
  harnessFiles: readonly string[];
  normalize(nativeEvent: string, payload: unknown, ctx: CaptureContext): HatEventDraft[];
}

/** Reads a string field from an untrusted payload. */
export function str(payload: unknown, key: string): string | undefined {
  const value = (payload as Record<string, unknown> | null)?.[key];
  return typeof value === "string" ? value : undefined;
}

/** Reads a non-negative integer field from an untrusted payload. */
export function int(payload: unknown, key: string): number | undefined {
  const value = (payload as Record<string, unknown> | null)?.[key];
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/** Reads a boolean field from an untrusted payload. */
export function bool(payload: unknown, key: string): boolean | undefined {
  const value = (payload as Record<string, unknown> | null)?.[key];
  return typeof value === "boolean" ? value : undefined;
}

/** Reads any field from an untrusted payload. */
export function field(payload: unknown, key: string): unknown {
  return payload !== null && typeof payload === "object"
    ? (payload as Record<string, unknown>)[key]
    : undefined;
}

/** Builds the common part of an agent draft. */
export function baseDraft(
  ctx: CaptureContext,
  source: AgentId,
  runId: string | undefined,
): Omit<HatEventDraft, "type" | "payload"> {
  return {
    id: ctx.newId(),
    schemaVersion: 1,
    occurredAt: ctx.occurredAt,
    source,
    ...(ctx.agentVersion ? { sourceVersion: ctx.agentVersion } : {}),
    projectId: ctx.projectId,
    ...(runId ? { runId } : {}),
    ...(ctx.git && (ctx.git.branch || ctx.git.headSha) ? { git: ctx.git } : {}),
    captureLevel: ctx.captureLevel,
  };
}

/**
 * Native payload kept as `raw` at the `full` capture level, without the
 * content fields already copied into the normalized payload (measured: keeping
 * them doubled the stored size per event, see bench/store.ts).
 */
export const RAW_DUPLICATE_KEYS = [
  "tool_input",
  "tool_response",
  "prompt",
  "last_assistant_message",
  "error",
] as const;

export function rawWithoutContent(payload: unknown): unknown {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return payload;
  return Object.fromEntries(
    Object.entries(payload).filter(
      ([key]) => !(RAW_DUPLICATE_KEYS as readonly string[]).includes(key),
    ),
  );
}

const toSlashes = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");
/** Windows paths compare case-insensitively. */
const comparable = (p: string) => (/^[a-z]:\//i.test(p) ? p.toLowerCase() : p);

function under(path: string, base: string | undefined): string | undefined {
  if (!base) return undefined;
  const b = toSlashes(base);
  if (!b) return undefined;
  const [cp, cb] = [comparable(path), comparable(b)];
  if (cp === cb) return "";
  return cp.startsWith(`${cb}/`) ? path.slice(b.length + 1) : undefined;
}

/**
 * Makes an absolute path from an agent payload safe to store and share:
 * relative to the project root when inside it, `~/…` when inside the user's
 * home, and only the file name otherwise. Never leaks the user name through
 * the home directory. Relative input paths are returned with `/` separators.
 */
export function portablePath(
  path: string,
  ctx: Pick<CaptureContext, "projectRoot" | "homeDir">,
): string {
  const p = toSlashes(path);
  if (!/^(\/|[a-z]:\/)/i.test(p)) return p;
  const inProject = under(p, ctx.projectRoot);
  if (inProject !== undefined) return inProject || ".";
  const inHome = under(p, ctx.homeDir);
  if (inHome !== undefined) return `~/${inHome}`;
  return p.slice(p.lastIndexOf("/") + 1);
}
