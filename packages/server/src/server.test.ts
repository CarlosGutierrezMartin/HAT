import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runHook } from "@hat/capture";
import type { ApiBoard, ApiFailures, ApiStreamEvent, HatEventDraft } from "@hat/core";
import { monotonicUlid } from "@hat/core/ulid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type RunningServer, startServer } from "./start.ts";

const FIXTURES = join(import.meta.dirname, "../../../fixtures/claude-code");
const newId = monotonicUlid();

const draft = (type: string, payload: object, extra: Partial<HatEventDraft> = {}) => ({
  id: newId(),
  schemaVersion: 1,
  occurredAt: new Date().toISOString(),
  source: "claude-code",
  projectId: "p1",
  runId: "run-1",
  type,
  payload,
  ...extra,
});

describe("HAT server", () => {
  let home: string;
  let server: RunningServer;

  const api = (path: string, init: RequestInit & { token?: string | null } = {}) => {
    const headers = new Headers(init.headers);
    if (init.token !== null) headers.set("x-hat-token", init.token ?? server.token);
    if (init.body) headers.set("content-type", "application/json");
    return fetch(`${server.url}${path}`, { ...init, headers });
  };
  const json = async <T>(path: string, init?: RequestInit & { token?: string | null }) =>
    (await (await api(path, init)).json()) as T;

  beforeEach(async () => {
    home = mkdtempSync(join(tmpdir(), "hat-server-"));
    const web = join(home, "web");
    mkdirSync(join(web, "assets"), { recursive: true });
    writeFileSync(join(web, "index.html"), "<!doctype html><title>HAT</title>");
    writeFileSync(join(web, "assets", "app.js"), "console.log(1)");
    writeFileSync(join(home, "secret.txt"), "top secret");
    server = await startServer({ home, version: "0.0.0-test", port: 0, webRoot: web });
  });
  afterEach(async () => {
    await server.close();
    rmSync(home, { recursive: true, force: true });
  });

  it("listens on loopback and records server.json", () => {
    expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(JSON.parse(readFileSync(join(home, "server.json"), "utf8")).port).toBe(server.port);
  });

  it("shuts down on POST /api/shutdown only with the token", async () => {
    expect((await api("/api/shutdown", { method: "POST", token: null })).status).toBe(401);
    expect(readFileSync(join(home, "server.json"), "utf8")).toContain(`${server.port}`);
    const res = await api("/api/shutdown", { method: "POST" });
    expect(res.status).toBe(200);
    await server.closed;
    expect(() => readFileSync(join(home, "server.json"), "utf8")).toThrow();
    await server.close(); // idempotent
  });

  it("rejects requests without a token, with a wrong token, a foreign Origin or a foreign Host", async () => {
    expect((await api("/api/health", { token: null })).status).toBe(401);
    expect((await api("/api/health", { token: "wrong" })).status).toBe(401);
    expect((await api("/api/health", { headers: { origin: "https://evil.example" } })).status).toBe(
      403,
    );
    const { request } = await import("node:http");
    const status = await new Promise<number>((resolve) => {
      request(
        {
          host: "127.0.0.1",
          port: server.port,
          path: "/api/health",
          headers: { host: `evil.example:${server.port}`, "x-hat-token": server.token },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      ).end();
    });
    expect(status).toBe(421);
    expect((await api("/api/health", { headers: { origin: server.url } })).status).toBe(200);
  });

  it("ingests batches in order, reports duplicates and rejects invalid events individually", async () => {
    const a = draft("session.started", { projectName: "widget" });
    const b = draft("prompt.submitted", { prompt: "Fix the login bug" });
    const res = await json<{ accepted: number; duplicates: number; rejected: unknown[] }>(
      "/api/ingest",
      {
        method: "POST",
        body: JSON.stringify({ events: [a, b, { type: "bogus" }, a] }),
      },
    );
    expect(res).toMatchObject({ accepted: 2, duplicates: 1, rejected: [{ index: 2 }] });
    const events = await json<{ seq: number; type: string }[]>("/api/runs/run-1/events");
    expect(events.map((e) => [e.seq, e.type])).toEqual([
      [1, "session.started"],
      [2, "prompt.submitted"],
    ]);
    expect(server.store.verify().ok).toBe(true);
    const projects = await json<{ id: string; name: string }[]>("/api/projects");
    expect(projects).toEqual([expect.objectContaining({ id: "p1", name: "widget" })]);
  });

  it("lets live hooks win over imported sessions (ADR 0028)", async () => {
    const post = (body: object) =>
      json<{ accepted: number; duplicates: number; skipped: number }>("/api/ingest", {
        method: "POST",
        body: JSON.stringify(body),
      });
    const imported = (runId: string, n: number) =>
      Array.from({ length: n }, () =>
        draft("tool.started", { toolName: "Bash" }, { runId, capture: "transcript" }),
      );
    // run-live was seen by hooks: its import is dropped, so nothing is counted twice.
    await post({ events: [draft("session.started", {}, { runId: "run-live", capture: "hook" })] });
    expect(await post({ mode: "import", events: imported("run-live", 2) })).toMatchObject({
      accepted: 0,
      skipped: 2,
    });
    // run-old predates HAT: its import is accepted, and importing it again is a no-op.
    const old = imported("run-old", 2);
    expect(await post({ mode: "import", events: old })).toMatchObject({ accepted: 2, skipped: 0 });
    expect(await post({ mode: "import", events: old })).toMatchObject({
      accepted: 0,
      duplicates: 2,
    });
    // Imported events do not count as live capture, and live ingest is never skipped.
    expect(server.store.runHasLiveCapture("run-old")).toBe(false);
    expect(await post({ events: imported("run-live", 1) })).toMatchObject({ accepted: 1 });
    expect(server.store.verify().ok).toBe(true);
  });

  it("serves recurring failures per project", async () => {
    const failed = (runId: string) =>
      draft("tool.failed", { toolName: "Bash", error: `Exit code 1 in /tmp/${runId}` }, { runId });
    await api("/api/ingest", {
      method: "POST",
      body: JSON.stringify({ events: [failed("run-a"), failed("run-b")] }),
    });
    const res = await json<ApiFailures>("/api/projects/p1/failures?days=7");
    expect(res.patterns).toEqual([
      expect.objectContaining({ toolName: "Bash", pattern: "Exit code <n> in <path>", runs: 2 }),
    ]);
    expect(Date.parse(res.since)).toBeGreaterThan(Date.now() - 8 * 86_400_000);
    expect((await api("/api/projects/p1/failures", { token: null })).status).toBe(401);
  });

  it("serves the board and records human actions as user events", async () => {
    await api("/api/ingest", {
      method: "POST",
      body: JSON.stringify({ events: [draft("session.started", {}), draft("turn.stopped", {})] }),
    });
    let board = await json<ApiBoard>("/api/projects/p1/board");
    expect(board.columns.review.map((c) => c.taskId)).toEqual(["auto-run-1"]);
    expect(
      (
        await api("/api/tasks/auto-run-1", {
          method: "PATCH",
          body: JSON.stringify({ action: "accept" }),
        })
      ).status,
    ).toBe(200);
    board = await json<ApiBoard>("/api/projects/p1/board");
    expect(board.columns.done).toHaveLength(1);
    const created = await json<{ id: string }>("/api/tasks", {
      method: "POST",
      body: JSON.stringify({ projectId: "p1", title: "Ship it" }),
    });
    expect(
      (
        await api(`/api/tasks/${created.id}/link-run`, {
          method: "POST",
          body: JSON.stringify({ runId: "run-1" }),
        })
      ).status,
    ).toBe(200);
    board = await json<ApiBoard>("/api/projects/p1/board");
    expect(board.columns.review.map((c) => c.title)).toEqual(["Ship it"]);
    const userEvents = server.store
      .events()
      .filter((e) => e.source === "user")
      .map((e) => e.type);
    expect(userEvents).toEqual(["task.accepted", "task.created", "run.linked"]);
    expect(
      (await api("/api/tasks", { method: "POST", body: JSON.stringify({ projectId: "p1" }) }))
        .status,
    ).toBe(400);
  });

  it("closes while a dashboard is still connected over SSE", async () => {
    const res = await api("/api/stream");
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body?.getReader();
    await reader?.read(); // the stream is open: "retry: …"
    await server.close();
    await server.closed;
    expect((await reader?.read())?.done).toBe(true);
  }, 5000);

  it("streams events over SSE and resumes from Last-Event-ID", async () => {
    await api("/api/ingest", {
      method: "POST",
      body: JSON.stringify({ events: [draft("session.started", {})] }),
    });
    const controller = new AbortController();
    const res = await api("/api/stream", {
      headers: { "last-event-id": "0" },
      signal: controller.signal,
    });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body?.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const readUntil = async (n: number) => {
      while ((buffer.match(/^data: /gm) ?? []).length < n) {
        const chunk = await reader?.read();
        if (!chunk || chunk.done) break;
        buffer += decoder.decode(chunk.value);
      }
    };
    await readUntil(1);
    await api("/api/ingest", {
      method: "POST",
      body: JSON.stringify({ events: [draft("tool.started", { toolName: "Bash" })] }),
    });
    await readUntil(2);
    controller.abort();
    const events = [...buffer.matchAll(/^data: (.+)$/gm)].map(
      (m) => JSON.parse(m[1] as string) as ApiStreamEvent,
    );
    expect(events.map((e) => [e.seq, e.type])).toEqual([
      [1, "session.started"],
      [2, "tool.started"],
    ]);
    expect(buffer).toContain("id: 2\n");
  });

  it("receives events from the real hook runtime end to end", async () => {
    const payload = JSON.parse(readFileSync(join(FIXTURES, "SessionStart.json"), "utf8"));
    payload.cwd = home;
    const outcome = await runHook("claude-code", "SessionStart", {
      env: { HAT_HOME: home },
      stdin: JSON.stringify(payload),
    });
    expect(outcome).toBe("sent");
    expect(server.store.events().map((e) => e.type)).toEqual([
      "session.started",
      "harness.snapshot",
    ]);
  });

  it("stores token usage from a real Claude Code OTLP export", async () => {
    await api("/api/ingest", {
      method: "POST",
      body: JSON.stringify({
        events: [draft("session.started", {}, { runId: "00000000-0000-4000-8000-000000000001" })],
      }),
    });
    const body = readFileSync(join(FIXTURES, "otlp-logs-api-request.json"), "utf8");
    expect((await api("/v1/logs", { method: "POST", body })).status).toBe(200);
    expect(
      (
        await api("/v1/metrics", {
          method: "POST",
          body: readFileSync(join(FIXTURES, "otlp-metrics.json"), "utf8"),
        })
      ).status,
    ).toBe(200);
    expect((await api("/v1/logs", { method: "POST", body, token: null })).status).toBe(401);
    const detail = await json<{ run: { usage: { inputTokens: number; reports: number } } }>(
      "/api/runs/00000000-0000-4000-8000-000000000001",
    );
    expect(detail.run.usage).toMatchObject({ inputTokens: 916, reports: 1 });
  });

  it("serves the dashboard without a token, with SPA fallback and no path traversal", async () => {
    const index = await api("/", { token: null });
    expect(index.status).toBe(200);
    expect(index.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(await (await api("/projects/p1/board", { token: null })).text()).toContain(
      "<title>HAT</title>",
    );
    expect(await (await api("/assets/app.js", { token: null })).text()).toBe("console.log(1)");
    const traversal = await api("/..%2Fsecret.txt", { token: null });
    expect(await traversal.text()).not.toContain("top secret");
  });
});

describe("spool ingestion at startup", () => {
  it("ingests pending batches in order and deletes the files", async () => {
    const home = mkdtempSync(join(tmpdir(), "hat-spool-"));
    try {
      mkdirSync(join(home, "spool"), { recursive: true });
      const batch = (events: object[]) => `${JSON.stringify({ events })}\n`;
      writeFileSync(
        join(home, "spool", "000000000000002-1-a.jsonl"),
        batch([draft("turn.stopped", {})]),
      );
      writeFileSync(
        join(home, "spool", "000000000000001-1-a.jsonl"),
        batch([draft("session.started", {})]),
      );
      writeFileSync(join(home, "spool", "000000000000003-1-a.jsonl"), "{broken");
      const server = await startServer({ home, version: "t", port: 0 });
      try {
        expect(server.spool).toEqual({ files: 2, batches: 2, failed: 1 });
        expect(server.store.events().map((e) => e.type)).toEqual([
          "session.started",
          "turn.stopped",
        ]);
      } finally {
        await server.close();
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
