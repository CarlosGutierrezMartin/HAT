import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hatEventDraftSchema, type IngestBatch } from "@hat/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runHook } from "./run.ts";

const FIXTURES = join(import.meta.dirname, "../../../fixtures");
const fixture = (agent: string, name: string) =>
  readFileSync(
    join(FIXTURES, agent === "codex" ? "codex/synthetic" : agent, `${name}.json`),
    "utf8",
  );

describe("runHook", () => {
  let home: string;
  let project: string;
  let server: Server | undefined;
  let received: { token?: string; batch: IngestBatch }[];

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "hat-home-"));
    project = mkdtempSync(join(tmpdir(), "hat-proj-"));
    writeFileSync(join(project, "AGENTS.md"), "Use pnpm. API_KEY=supersecretvalue\n");
    received = [];
  });
  afterEach(async () => {
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    server = undefined;
    rmSync(home, { recursive: true, force: true });
    rmSync(project, { recursive: true, force: true });
  });

  const startServer = async (status = 200) => {
    const srv = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        received.push({ token: req.headers["x-hat-token"] as string, batch: JSON.parse(body) });
        res.writeHead(status).end("{}");
      });
    });
    server = srv;
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const port = (srv.address() as AddressInfo).port;
    writeFileSync(join(home, "server.json"), JSON.stringify({ port, pid: 1, startedAt: "" }));
    writeFileSync(join(home, "token"), "t0ken\n");
  };

  const payloadIn = (agent: string, name: string) => {
    const data = JSON.parse(fixture(agent, name));
    data.cwd = project;
    return JSON.stringify(data);
  };
  const env = () => ({ HAT_HOME: home });

  it("sends a SessionStart batch with a harness snapshot and redacted blobs", async () => {
    await startServer();
    const outcome = await runHook("claude-code", "SessionStart", {
      env: env(),
      stdin: payloadIn("claude-code", "SessionStart"),
    });
    expect(outcome).toBe("sent");
    expect(received).toHaveLength(1);
    const { token, batch } = received[0] as { token: string; batch: IngestBatch };
    expect(token).toBe("t0ken");
    expect(batch.events.map((e) => (e as { type: string }).type)).toEqual([
      "session.started",
      "harness.snapshot",
    ]);
    for (const event of batch.events)
      expect(hatEventDraftSchema.safeParse(event).error).toBeUndefined();
    const started = batch.events[0] as { payload: { harnessSnapshotId: string } };
    const snapshot = batch.events[1] as {
      payload: { snapshotId: string; files: { path: string }[] };
    };
    expect(started.payload.harnessSnapshotId).toBe(snapshot.payload.snapshotId);
    expect(snapshot.payload.files.map((f) => f.path)).toEqual(["AGENTS.md"]);
    expect(batch.blobs?.[0]?.content).toBe("Use pnpm. API_KEY=[REDACTED:env-assignment]\n");
  });

  it("spools when the server is unreachable, and when it rejects the batch", async () => {
    expect(await runHook("codex", "Stop", { env: env(), stdin: payloadIn("codex", "Stop") })).toBe(
      "spooled",
    );
    await startServer(500);
    expect(await runHook("codex", "Stop", { env: env(), stdin: payloadIn("codex", "Stop") })).toBe(
      "spooled",
    );
    const files = readdirSync(join(home, "spool"));
    expect(files).toHaveLength(2);
    const batch = JSON.parse(
      readFileSync(join(home, "spool", files[0] as string), "utf8"),
    ) as IngestBatch;
    expect(batch.events[0]).toMatchObject({ type: "turn.stopped", source: "codex" });
  });

  it("applies the repository capture level", async () => {
    writeFileSync(join(project, "hat.config.json"), JSON.stringify({ captureLevel: "minimal" }));
    await startServer();
    await runHook("claude-code", "UserPromptSubmit", {
      env: env(),
      stdin: payloadIn("claude-code", "UserPromptSubmit"),
    });
    const event = received[0]?.batch.events[0] as {
      captureLevel: string;
      payload: Record<string, unknown>;
    };
    expect(event.captureLevel).toBe("minimal");
    expect(event.payload).not.toHaveProperty("prompt");
  });

  it("ignores unknown agents and events, and logs instead of throwing on bad input", async () => {
    expect(await runHook("other", "Stop", { env: env(), stdin: "{}" })).toBe("ignored");
    expect(await runHook("claude-code", "FutureEvent", { env: env(), stdin: "{}" })).toBe(
      "ignored",
    );
    expect(await runHook("claude-code", "Stop", { env: env(), stdin: "{not json" })).toBe("error");
    const log = readFileSync(join(home, "logs", "hook.log"), "utf8");
    expect(JSON.parse(log.trim())).toMatchObject({
      level: "error",
      agent: "claude-code",
      event: "Stop",
    });
  });

  it("does not wait longer than the timeout for a hung server", async () => {
    server = createServer(() => {
      // Never answers.
    });
    await new Promise<void>((r) => server?.listen(0, "127.0.0.1", () => r()));
    mkdirSync(home, { recursive: true });
    writeFileSync(
      join(home, "server.json"),
      JSON.stringify({ port: (server.address() as AddressInfo).port }),
    );
    writeFileSync(join(home, "token"), "t");
    const start = performance.now();
    const outcome = await runHook("codex", "Stop", {
      env: env(),
      stdin: payloadIn("codex", "Stop"),
      timeoutMs: 100,
    });
    expect(outcome).toBe("spooled");
    expect(performance.now() - start).toBeLessThan(1000);
    server.closeAllConnections();
  });
});
