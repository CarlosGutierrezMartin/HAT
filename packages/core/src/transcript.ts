import type { CaptureContext, GitInfo } from "./adapter.ts";
import type { AgentId, CaptureLevel } from "./enums.ts";
import type { HatEventDraft } from "./schema.ts";
import { sha256Hex } from "./sha256.ts";
import { deterministicUlid } from "./ulid.ts";

/**
 * Contract for session importers (brief v2 §13, ADR 0028). Agents write their
 * sessions to local files whose format is not a documented API, so parsers
 * are defensive: they never throw on a record they do not understand, they
 * count it instead, and they tag their output with the parser version.
 */

/** Where an importer puts a session's events. */
export interface ProjectRef {
  projectId: string;
  projectName?: string;
  projectRoot?: string;
}

export interface TranscriptOptions {
  captureLevel: CaptureLevel;
  /** Maps the session's working directory to a HAT project. */
  resolveProject: (cwd: string | undefined) => ProjectRef;
  homeDir?: string;
}

/** What a parser saw, so `hat import` and `hat doctor` can report format drift. */
export interface TranscriptStats {
  /** Non-empty lines read. */
  records: number;
  /** Lines that were not valid JSON objects. */
  malformed: number;
  /** Record kinds the parser does not know, with their counts. */
  unknown: Record<string, number>;
}

export interface ImportedSession {
  agent: AgentId;
  runId: string;
  /** Present when the session is a subagent of another session. */
  parentRunId?: string;
  agentVersion?: string;
  /** Version of the parser that produced the drafts. */
  parserVersion: string;
  drafts: HatEventDraft[];
  stats: TranscriptStats;
}

export const emptyStats = (): TranscriptStats => ({ records: 0, malformed: 0, unknown: {} });

export function countUnknown(stats: TranscriptStats, kind: string): void {
  const key = kind.slice(0, 80) || "(empty)";
  stats.unknown[key] = (stats.unknown[key] ?? 0) + 1;
}

/** Parses JSON Lines, counting lines that are not JSON objects. */
export function* jsonLines(
  text: string,
  stats: TranscriptStats,
): Generator<Record<string, unknown>> {
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    stats.records++;
    try {
      const value: unknown = JSON.parse(line);
      if (value !== null && typeof value === "object" && !Array.isArray(value)) {
        yield value as Record<string, unknown>;
      } else {
        stats.malformed++;
      }
    } catch {
      stats.malformed++;
    }
  }
}

/**
 * Builds the CaptureContext for one imported event. Its ID is derived from
 * the agent, the run and a key that is unique within the run, so a second
 * import of the same session produces the same IDs.
 */
export function importContext(
  agent: AgentId,
  runId: string,
  key: string,
  occurredAt: string,
  project: ProjectRef,
  options: TranscriptOptions,
  extra: { agentVersion?: string | undefined; git?: GitInfo | undefined } = {},
): CaptureContext {
  const time = Date.parse(occurredAt);
  return {
    occurredAt,
    projectId: project.projectId,
    ...(project.projectName ? { projectName: project.projectName } : {}),
    ...(project.projectRoot ? { projectRoot: project.projectRoot } : {}),
    ...(options.homeDir ? { homeDir: options.homeDir } : {}),
    captureLevel: options.captureLevel,
    ...(extra.agentVersion ? { agentVersion: extra.agentVersion } : {}),
    ...(extra.git && (extra.git.branch || extra.git.headSha) ? { git: extra.git } : {}),
    newId: () =>
      deterministicUlid(Number.isNaN(time) ? 0 : time, `${agent}\0${runId}\0${key}`, sha256Hex),
  };
}

/** A valid UTC ISO 8601 timestamp (`…Z`), or undefined. */
export function isoTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}
