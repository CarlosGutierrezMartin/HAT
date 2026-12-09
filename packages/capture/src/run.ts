import { claudeCodeNormalizer } from "@hat/adapter-claude-code";
import { codexNormalizer } from "@hat/adapter-codex";
import type { HatEventDraft, IngestBatch } from "@hat/core";
import type { AgentNormalizer } from "@hat/core/adapter";
import { applyCaptureLevel } from "@hat/core/capture";
import { homePath, resolveHatHome } from "@hat/core/home";
import { redact, redactString } from "@hat/core/redact";
import { monotonicUlid } from "@hat/core/ulid";
import {
  type GlobalConfig,
  loadProjectConfig,
  readJson,
  readToken,
  resolveCaptureLevel,
  type ServerInfo,
} from "./config.ts";
import { saveRawFixture } from "./fixtures.ts";
import { snapshotHarness } from "./harness.ts";
import { logLine } from "./log.ts";
import { detectProject } from "./project.ts";
import { DEFAULT_TIMEOUT_MS, postBatch, spoolBatch } from "./transport.ts";

export const NORMALIZERS: Record<string, AgentNormalizer> = {
  "claude-code": claudeCodeNormalizer,
  codex: codexNormalizer,
};

const homeDir = (): string | undefined => process.env.HOME || process.env.USERPROFILE || undefined;

export interface HookIo {
  env: NodeJS.ProcessEnv;
  stdin: string;
  now?: () => Date;
  timeoutMs?: number;
}

export type HookOutcome = "sent" | "spooled" | "ignored" | "error";

// Math.random is enough for ID uniqueness and avoids loading node:crypto on every event.
const newId = monotonicUlid((bytes) => bytes.map(() => Math.floor(Math.random() * 256)));

/** Builds the batch for one native hook invocation. Exported for tests and benchmarks. */
export function buildBatch(
  agent: string,
  nativeEvent: string,
  payload: unknown,
  io: HookIo,
  home: string,
  globalConfig: GlobalConfig | undefined = readJson<GlobalConfig>(homePath(home, "config")),
): IngestBatch | null {
  const normalizer = NORMALIZERS[agent];
  if (!normalizer) return null;
  const cwd =
    (payload &&
    typeof payload === "object" &&
    typeof (payload as { cwd?: unknown }).cwd === "string"
      ? (payload as { cwd: string }).cwd
      : undefined) ?? process.cwd();
  const project = detectProject(cwd);
  const projectConfig = loadProjectConfig(project.root);
  const captureLevel = resolveCaptureLevel(globalConfig, projectConfig);
  const occurredAt = (io.now?.() ?? new Date()).toISOString();
  const ctx = {
    occurredAt,
    projectId: project.id,
    projectName: projectConfig?.name ?? project.name,
    ...(project.git ? { git: project.git } : {}),
    captureLevel,
    projectRoot: project.root,
    ...(homeDir() ? { homeDir: homeDir() as string } : {}),
    newId,
  };
  let drafts: HatEventDraft[] = normalizer.normalize(nativeEvent, payload, ctx);
  if (drafts.length === 0) return null;

  let blobs: IngestBatch["blobs"];
  const started = drafts.find((d) => d.type === "session.started");
  if (started) {
    const snapshot = snapshotHarness(
      project.root,
      projectConfig?.harnessFiles ?? normalizer.harnessFiles,
      {
        includeContent: captureLevel !== "minimal",
        redact: (text) => redactString(text).value,
      },
    );
    (started.payload as { harnessSnapshotId?: string }).harnessSnapshotId = snapshot.snapshotId;
    drafts.push({
      id: newId(),
      schemaVersion: 1,
      occurredAt,
      source: normalizer.id,
      projectId: project.id,
      ...(started.runId ? { runId: started.runId } : {}),
      captureLevel,
      type: "harness.snapshot",
      payload: { snapshotId: snapshot.snapshotId, files: snapshot.files },
    });
    if (snapshot.blobs.length > 0) blobs = snapshot.blobs;
  }
  drafts = drafts.map(
    (d) => redact(applyCaptureLevel({ ...d, capture: "hook" }, captureLevel)).value,
  );
  return blobs ? { events: drafts, blobs } : { events: drafts };
}

/**
 * Entry point of `hat hook <agent> <event>`. Never throws and never writes to
 * stdout: failures are logged to `~/.hat/logs/hook.log` (brief §11).
 */
export async function runHook(
  agent: string,
  nativeEvent: string,
  io: HookIo,
): Promise<HookOutcome> {
  const home = resolveHatHome(io.env);
  try {
    const payload: unknown = io.stdin.trim() ? JSON.parse(io.stdin) : {};
    const globalConfig = readJson<GlobalConfig>(homePath(home, "config"));
    if (globalConfig?.captureFixtures === true) {
      try {
        saveRawFixture(home, agent, nativeEvent, payload, newId());
      } catch (error) {
        logLine(home, "hook", {
          level: "warn",
          agent,
          event: nativeEvent,
          message: `fixture capture failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
    const batch = buildBatch(agent, nativeEvent, payload, io, home, globalConfig);
    if (!batch) return "ignored";
    const body = JSON.stringify(batch);
    const server = readJson<ServerInfo>(homePath(home, "server"));
    const token = readToken(home);
    if (
      server?.port &&
      token &&
      (await postBatch(server.port, token, body, io.timeoutMs ?? DEFAULT_TIMEOUT_MS))
    ) {
      return "sent";
    }
    spoolBatch(home, body);
    return "spooled";
  } catch (error) {
    logLine(home, "hook", {
      level: "error",
      agent,
      event: nativeEvent,
      message: error instanceof Error ? error.message : String(error),
    });
    return "error";
  }
}
