import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { normalizeRemote } from "@hat/capture";
import {
  type ApiBoard,
  type ApiFailures,
  type ApiHealth,
  type ApiStreamEvent,
  createGoalSchema,
  createTaskSchema,
  EMPTY_COLUMNS,
  type HatEvent,
  type HatEventDraft,
  ingestBatchSchema,
  linkRunSchema,
  type Settings,
  settingsSchema,
  updateGoalSchema,
  updateTaskSchema,
} from "@hat/core";
import { formatJsonLike, parseJsonObject, readText } from "@hat/core/files";
import { homePath } from "@hat/core/home";
import { sha256Hex } from "@hat/core/sha256";
import { monotonicUlid } from "@hat/core/ulid";
import type { EventStore } from "@hat/store";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type { z } from "zod";
import { usageFromLogs, usageFromTraces } from "./otlp.ts";
import { hostAllowed, originAllowed, tokenFromHeaders, tokenMatches } from "./security.ts";
import { SseHub } from "./sse.ts";

/** Window for the recurring-failures panel unless the client asks for another. */
const FAILURE_WINDOW_DAYS = 30;

export interface AppOptions {
  store: EventStore;
  home: string;
  token: string;
  version: string;
  /** Directory with the built dashboard; the API works without it. */
  webRoot?: string;
  now?: () => Date;
  /** Called after `POST /api/shutdown` has replied (`hat stop`, ADR 0021). */
  onShutdown?: () => void;
}

export interface HatApp {
  app: FastifyInstance;
  hub: SseHub;
  /** Set once listening; Host and Origin are validated against it. */
  state: { port: number };
  /** Appends drafts and notifies SSE clients. Returns counts. */
  ingest: (batch: unknown) => {
    accepted: number;
    duplicates: number;
    /** Imported events dropped because hooks already captured their run. */
    skipped: number;
    rejected: { index: number; error: string }[];
  };
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success)
    throw new HttpError(400, result.error.issues.map((i) => i.message).join("; "));
  return result.data;
}

export function createApp(options: AppOptions): HatApp {
  const { store, home, token } = options;
  const now = options.now ?? (() => new Date());
  const newId = monotonicUlid();
  const hub = new SseHub();
  const state = { port: 0 };
  const app = Fastify({ logger: false, bodyLimit: 16 * 1024 * 1024 });

  const toStream = (e: HatEvent): ApiStreamEvent => ({
    seq: e.seq,
    type: e.type,
    projectId: e.projectId,
    ...(e.runId ? { runId: e.runId } : {}),
    ...(e.taskId ? { taskId: e.taskId } : {}),
  });

  const append = (draft: HatEventDraft | unknown) => {
    const result = store.append(draft);
    if (!result.duplicate) hub.publish(toStream(result.event));
    return result;
  };

  const ingest: HatApp["ingest"] = (input) => {
    const batch = parse(ingestBatchSchema, input);
    if (batch.blobs?.length) store.putBlobs(batch.blobs);
    let accepted = 0;
    let duplicates = 0;
    let skipped = 0;
    const rejected: { index: number; error: string }[] = [];
    const live = new Map<string, boolean>();
    const capturedLive = (draft: unknown): boolean => {
      const runId = (draft as { runId?: unknown } | null)?.runId;
      if (batch.mode !== "import" || typeof runId !== "string") return false;
      if (!live.has(runId)) live.set(runId, store.runHasLiveCapture(runId));
      return live.get(runId) === true;
    };
    batch.events.forEach((draft, index) => {
      if (capturedLive(draft)) {
        skipped++;
        return;
      }
      try {
        if (append(draft).duplicate) duplicates++;
        else accepted++;
      } catch (error) {
        rejected.push({
          index,
          error: error instanceof Error ? error.message.slice(0, 500) : String(error),
        });
      }
    });
    return { accepted, duplicates, skipped, rejected };
  };

  const settingsPath = homePath(home, "config");
  const readSettings = (): Settings => {
    try {
      return settingsSchema.parse(parseJsonObject(readText(settingsPath)));
    } catch {
      return {};
    }
  };

  const userEvent = (
    type: string,
    projectId: string,
    ids: Partial<Record<"taskId" | "goalId" | "runId", string>>,
    payload: object,
  ) =>
    append({
      id: newId(),
      schemaVersion: 1,
      occurredAt: now().toISOString(),
      source: "user",
      capture: "user",
      projectId,
      ...ids,
      type,
      payload,
    });

  // Security (ADR 0007): Host and Origin on every request, token on everything but static files.
  app.addHook("onRequest", async (req, reply) => {
    if (!hostAllowed(req.headers.host, state.port))
      return reply.code(421).send({ error: "Invalid Host" });
    if (!originAllowed(req.headers.origin, state.port))
      return reply.code(403).send({ error: "Invalid Origin" });
    const needsToken = req.url.startsWith("/api/") || req.url.startsWith("/v1/");
    if (needsToken && !tokenMatches(token, tokenFromHeaders(req.headers))) {
      return reply.code(401).send({ error: "Missing or invalid token" });
    }
  });

  app.addHook("onSend", async (_req, reply, payload) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("x-frame-options", "DENY");
    return payload;
  });

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ error: error.message });
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    const message = error instanceof Error ? error.message : String(error);
    return reply.code(status).send({ error: status === 500 ? "Internal error" : message });
  });

  app.get("/api/health", async (): Promise<ApiHealth> => {
    const head = store.head();
    return { ok: true, version: options.version, events: head.seq, headHash: head.hash };
  });

  app.post("/api/ingest", async (req) => ingest(req.body));

  app.post("/api/shutdown", async (_req, reply) => {
    if (!options.onShutdown) return reply.code(404).send({ error: "Not found" });
    reply.raw.once("finish", () => setImmediate(() => options.onShutdown?.()));
    return { ok: true };
  });

  app.get("/api/projects", async () => store.projects());

  app.get("/api/projects/:id/board", async (req): Promise<ApiBoard> => {
    const { id } = req.params as { id: string };
    const staleAfterMinutes = readSettings().staleAfterMinutes;
    const columns = EMPTY_COLUMNS();
    for (const card of store.board(id, staleAfterMinutes ? { staleAfterMinutes } : undefined)) {
      columns[card.column].push(card);
    }
    return { projectId: id, columns, goals: store.goals(id) };
  });

  app.get("/api/projects/:id/failures", async (req): Promise<ApiFailures> => {
    const { id } = req.params as { id: string };
    const { days } = req.query as { days?: string };
    const n = Number.parseInt(days ?? "", 10);
    const window = Number.isFinite(n) && n > 0 && n <= 3650 ? n : FAILURE_WINDOW_DAYS;
    const since = new Date(Date.now() - window * 86_400_000).toISOString();
    return { projectId: id, since, patterns: store.recurringFailures(id, { since }) };
  });

  app.get("/api/runs/:id", async (req) => {
    const { id } = req.params as { id: string };
    const run = store.run(id);
    if (!run) throw new HttpError(404, "Run not found");
    const task = store.task(run.taskId);
    return {
      run,
      task: task && { id: task.id, title: task.title, origin: task.origin },
      metrics: store.runMetrics(id),
    };
  });

  app.get("/api/runs/:id/events", async (req) => {
    const { id } = req.params as { id: string };
    const q = req.query as { after?: string; limit?: string };
    return store.events({
      runId: id,
      afterSeq: Number(q.after ?? 0) || 0,
      limit: Number(q.limit ?? 500) || 500,
    });
  });

  app.get("/api/tasks/:id", async (req) => {
    const { id } = req.params as { id: string };
    const task = store.task(id);
    if (!task) throw new HttpError(404, "Task not found");
    return { task, runs: store.runsForTask(id) };
  });

  app.post("/api/tasks", async (req, reply) => {
    const body = parse(createTaskSchema, req.body);
    const taskId = newId();
    userEvent(
      "task.created",
      body.projectId,
      { taskId, ...(body.goalId ? { goalId: body.goalId } : {}) },
      { title: body.title },
    );
    return reply.code(201).send({ id: taskId });
  });

  app.patch("/api/tasks/:id", async (req) => {
    const { id } = req.params as { id: string };
    const body = parse(updateTaskSchema, req.body);
    const task = store.task(id);
    if (!task) throw new HttpError(404, "Task not found");
    if (body.title !== undefined)
      userEvent("task.updated", task.projectId, { taskId: id }, { title: body.title });
    if (body.action === "accept") userEvent("task.accepted", task.projectId, { taskId: id }, {});
    if (body.action === "drop")
      userEvent(
        "task.dropped",
        task.projectId,
        { taskId: id },
        body.reason ? { reason: body.reason } : {},
      );
    if (body.action === "reopen") userEvent("task.reopened", task.projectId, { taskId: id }, {});
    return { ok: true };
  });

  app.post("/api/tasks/:id/link-run", async (req) => {
    const { id } = req.params as { id: string };
    const { runId } = parse(linkRunSchema, req.body);
    const task = store.task(id);
    const run = store.run(runId);
    if (!task || !run) throw new HttpError(404, "Task or run not found");
    if (task.projectId !== run.projectId)
      throw new HttpError(400, "Run belongs to another project");
    userEvent("run.linked", task.projectId, { taskId: id, runId }, {});
    return { ok: true };
  });

  app.get("/api/projects/:id/goals", async (req) => store.goals((req.params as { id: string }).id));

  app.post("/api/goals", async (req, reply) => {
    const body = parse(createGoalSchema, req.body);
    const goalId = newId();
    userEvent(
      "goal.created",
      body.projectId,
      { goalId },
      {
        title: body.title,
        ...(body.acceptanceCriteria ? { acceptanceCriteria: body.acceptanceCriteria } : {}),
      },
    );
    return reply.code(201).send({ id: goalId });
  });

  app.patch("/api/goals/:id", async (req) => {
    const { id } = req.params as { id: string };
    const body = parse(updateGoalSchema, req.body);
    const projectId = (req.query as { projectId?: string }).projectId;
    if (!projectId) throw new HttpError(400, "projectId query parameter is required");
    userEvent("goal.updated", projectId, { goalId: id }, body);
    return { ok: true };
  });

  app.get("/api/settings", async () => readSettings());

  app.put("/api/settings", async (req) => {
    const body = parse(settingsSchema, req.body);
    const before = readText(settingsPath);
    const merged = { ...parseJsonObject(before), ...body };
    writeFileSync(settingsPath, formatJsonLike(merged, before));
    return readSettings();
  });

  app.get("/api/stream", (req: FastifyRequest, reply: FastifyReply) => {
    const lastId = Number(
      req.headers["last-event-id"] ?? (req.query as { after?: string }).after ?? NaN,
    );
    const backlog = Number.isFinite(lastId)
      ? store.events({ afterSeq: lastId, limit: 5000 }).map(toStream)
      : [];
    reply.hijack();
    hub.add(reply.raw, backlog);
  });

  // OTLP/HTTP JSON receiver (ADR 0017). Metrics are accepted and discarded so exporters do not error.
  const projectFor = (runId: string, repositoryUrl: string | undefined) =>
    store.run(runId)?.projectId ??
    (repositoryUrl
      ? `p_${sha256Hex(`remote:${normalizeRemote(repositoryUrl)}`).slice(0, 16)}`
      : "p_unassigned");
  const otlp = (extract: typeof usageFromLogs) => async (req: FastifyRequest) => {
    const drafts = extract(req.body, { newId, now, projectFor });
    for (const draft of drafts) {
      try {
        append(draft);
      } catch {
        // A malformed record must not make the exporter retry the whole batch.
      }
    }
    return {};
  };
  app.post("/v1/logs", otlp(usageFromLogs));
  app.post("/v1/traces", otlp(usageFromTraces));
  app.post("/v1/metrics", async () => ({}));

  // Dashboard (static files with SPA fallback). No token: the page gets it from the URL fragment.
  if (options.webRoot && existsSync(options.webRoot)) {
    const root = options.webRoot;
    app.setNotFoundHandler(async (req, reply) => {
      if (req.method !== "GET" || req.url.startsWith("/api/") || req.url.startsWith("/v1/")) {
        return reply.code(404).send({ error: "Not found" });
      }
      const pathname = decodeURIComponent(req.url.split("?")[0] ?? "/");
      const candidate = normalize(join(root, pathname));
      const insideRoot =
        candidate === root || candidate.startsWith(root.endsWith(sep) ? root : root + sep);
      const file =
        insideRoot && existsSync(candidate) && statSync(candidate).isFile()
          ? candidate
          : join(root, "index.html");
      const isIndex = file.endsWith("index.html");
      reply.header("content-type", MIME[extname(file)] ?? "application/octet-stream");
      reply.header("cache-control", isIndex ? "no-store" : "public, max-age=31536000, immutable");
      if (isIndex) {
        reply.header(
          "content-security-policy",
          "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        );
      }
      return reply.send(readFileSync(file));
    });
  }

  // preClose, not onClose: an open SSE response would keep server.close() waiting forever.
  app.addHook("preClose", async () => hub.close());
  return { app, hub, state, ingest };
}
