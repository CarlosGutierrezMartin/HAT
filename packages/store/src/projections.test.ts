import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventStore } from "./event-store.ts";
import { autoTaskId } from "./projections.ts";
import { draft } from "./test-helpers.ts";

let now = new Date("2026-09-23T12:05:00.000Z");
const clock = () => now;

describe("projections", () => {
  let store: EventStore;
  beforeEach(() => {
    now = new Date("2026-09-23T12:05:00.000Z");
    store = EventStore.open(":memory:", { now: clock });
  });
  afterEach(() => store.close());

  const column = (taskId = autoTaskId("run-1")) =>
    store.board("project-1").find((card) => card.taskId === taskId)?.column;

  it("creates one automatic task per run, titled from the first prompt", () => {
    store.append(draft("session.started", { model: "m1" }));
    store.append(draft("prompt.submitted", { prompt: "  Fix the\nflaky   test  " }, { minute: 1 }));
    store.append(draft("prompt.submitted", { prompt: "second prompt" }, { minute: 2 }));
    const [card] = store.board("project-1");
    expect(card).toMatchObject({
      taskId: "auto-run-1",
      title: "Fix the flaky test",
      origin: "auto",
      attempts: 1,
    });
    expect(card?.latestRun).toMatchObject({ model: "m1", turns: 2, signal: "active" });
  });

  it("moves through the board columns as the run progresses", () => {
    store.append(draft("session.started", {}, { minute: 0 }));
    expect(column()).toBe("working");
    store.append(
      draft("permission.requested", { reason: "permission", toolName: "Bash" }, { minute: 1 }),
    );
    expect(column()).toBe("needs_you");
    store.append(draft("tool.started", { toolName: "Bash" }, { minute: 2 }));
    store.append(draft("tool.failed", { toolName: "Bash", error: "Exit code 1" }, { minute: 3 }));
    expect(column()).toBe("working");
    store.append(draft("turn.stopped", {}, { minute: 4 }));
    expect(column()).toBe("review");
    store.append(
      draft(
        "task.accepted",
        {},
        { source: "user", runId: undefined, taskId: "auto-run-1", minute: 5 },
      ),
    );
    expect(column()).toBe("done");
    expect(store.run("run-1")).toMatchObject({ toolCalls: 1, toolFailures: 1 });
  });

  it("marks quiet active runs as needing the human", () => {
    store.append(draft("tool.started", { toolName: "Bash" }, { minute: 0 }));
    now = new Date("2026-09-23T12:30:00.000Z");
    expect(column()).toBe("needs_you");
  });

  it("uses occurredAt, not arrival order, for the run's last signal", () => {
    store.append(draft("turn.stopped", {}, { minute: 4 }));
    store.append(draft("tool.completed", { toolName: "Read" }, { minute: 3 }));
    expect(store.run("run-1")).toMatchObject({
      signal: "stopped",
      startedAt: "2026-09-23T12:03:00.000Z",
    });
  });

  it("maps failures and interruptions", () => {
    store.append(draft("turn.failed", { errorType: "rate_limit" }));
    expect(column()).toBe("dropped");
    store.append(draft("turn.interrupted", {}, { source: "codex", runId: "run-2", minute: 1 }));
    expect(column(autoTaskId("run-2"))).toBe("review");
  });

  it("links runs as attempts of a user task and removes the empty automatic task", () => {
    store.append(
      draft(
        "task.created",
        { title: "Ship login" },
        { source: "user", runId: undefined, taskId: "t1" },
      ),
    );
    expect(column("t1")).toBe("backlog");
    store.append(draft("session.started", {}, { runId: "run-a", minute: 1 }));
    store.append(draft("session.started", {}, { runId: "run-b", minute: 2 }));
    store.append(
      draft("run.linked", {}, { source: "user", runId: "run-a", taskId: "t1", minute: 3 }),
    );
    store.append(
      draft("run.linked", {}, { source: "user", runId: "run-b", taskId: "t1", minute: 4 }),
    );
    const board = store.board("project-1");
    expect(board.map((c) => c.taskId)).toEqual(["t1"]);
    expect(board[0]).toMatchObject({
      title: "Ship login",
      attempts: 2,
      latestRun: { id: "run-b" },
    });
  });

  it("rebuilds identical projections from the log", () => {
    store.append(
      draft("goal.created", { title: "Auth" }, { source: "user", runId: undefined, goalId: "g1" }),
    );
    store.append(
      draft(
        "task.created",
        { title: "Login" },
        { source: "user", runId: undefined, taskId: "t1", goalId: "g1" },
      ),
    );
    store.append(draft("session.started", {}, { minute: 1 }));
    store.append(draft("prompt.submitted", { prompt: "go" }, { minute: 2 }));
    store.append(draft("run.linked", {}, { source: "user", taskId: "t1", minute: 3 }));
    store.append(draft("session.started", {}, { runId: "run-2", minute: 4 }));
    store.append(
      draft(
        "task.dropped",
        { reason: "dup" },
        { source: "user", runId: undefined, taskId: "auto-run-2", minute: 5 },
      ),
    );
    const before = {
      board: store.board("project-1"),
      run: store.run("run-1"),
      projects: store.projects(),
    };
    expect(store.rebuild()).toEqual({ events: 7 });
    expect({
      board: store.board("project-1"),
      run: store.run("run-1"),
      projects: store.projects(),
    }).toEqual(before);
  });
});

describe("usage, harness and metrics", () => {
  let store: EventStore;
  beforeEach(() => {
    now = new Date("2026-09-23T12:30:00.000Z");
    store = EventStore.open(":memory:", { now: clock });
  });
  afterEach(() => store.close());

  it("accumulates reported usage without touching the board signal", () => {
    store.append(draft("session.started", { projectName: "widget" }));
    store.append(draft("turn.stopped", {}, { minute: 1 }));
    const usage = {
      inputTokens: 900,
      outputTokens: 12,
      cacheReadTokens: 5,
      agentEstimatedCostMicros: 976,
      model: "m",
    };
    store.append(draft("usage.reported", usage, { minute: 2 }));
    store.append(draft("usage.reported", usage, { minute: 3 }));
    const run = store.run("run-1");
    expect(run?.signal).toBe("stopped");
    expect(run?.lastEventAt).toBe("2026-09-23T12:01:00.000Z");
    expect(run?.usage).toMatchObject({
      reports: 2,
      inputTokens: 1800,
      outputTokens: 24,
      cacheReadTokens: 10,
      agentEstimatedCostMicros: 1952,
    });
    expect(store.projects()[0]).toMatchObject({ name: "widget", runs: 1, tasks: { total: 1 } });
  });

  it("computes time waiting for the human", () => {
    store.append(draft("session.started", {}, { minute: 0 }));
    store.append(draft("permission.requested", { reason: "permission" }, { minute: 2 }));
    store.append(draft("tool.started", { toolName: "Bash" }, { minute: 5 }));
    store.append(draft("permission.requested", { reason: "idle" }, { minute: 6 }));
    store.append(draft("prompt.submitted", {}, { minute: 7 }));
    store.append(draft("session.ended", {}, { minute: 10 }));
    expect(store.runMetrics("run-1")).toEqual({
      durationMs: 600_000,
      turns: 1,
      toolCalls: 1,
      toolFailures: 0,
      waitingForHumanMs: 240_000,
    });
  });

  it("reopens a run when its session is resumed, whatever the arrival order", () => {
    store.append(draft("session.started", {}, { minute: 0 }));
    store.append(draft("session.ended", {}, { minute: 5 }));
    expect(store.run("run-1")?.endedAt).toBe("2026-09-23T12:05:00.000Z");
    store.append(draft("session.started", { trigger: "resume" }, { minute: 10 }));
    expect(store.run("run-1")?.endedAt).toBeNull();
    // A late copy of an end older than the resume changes nothing.
    store.append(draft("session.ended", {}, { minute: 7 }));
    expect(store.run("run-1")?.endedAt).toBeNull();
    store.append(draft("session.ended", {}, { minute: 20 }));
    expect(store.run("run-1")?.endedAt).toBe("2026-09-23T12:20:00.000Z");
    store.rebuild();
    expect(store.run("run-1")?.endedAt).toBe("2026-09-23T12:20:00.000Z");
  });

  it("audits deliveries for signs of lost events", () => {
    const since = "2026-09-23T00:00:00.000Z";
    store.append(draft("session.started", {}, { minute: 0 }));
    store.append(draft("tool.started", { toolName: "Bash", toolUseId: "a" }, { minute: 1 }));
    store.append(draft("tool.completed", { toolName: "Bash", toolUseId: "a" }, { minute: 2 }));
    store.append(draft("tool.started", { toolName: "Read", toolUseId: "b" }, { minute: 3 }));
    store.append(draft("tool.started", { toolName: "Read" }, { minute: 3 }));
    // Still active: an open tool call is normal.
    expect(store.deliveryAudit(since)).toMatchObject({
      unmatchedToolCalls: 0,
      runsWithoutStart: 0,
    });
    store.append(draft("session.ended", {}, { minute: 4 }));
    store.append(draft("turn.stopped", {}, { minute: 5, runId: "run-2" }));
    expect(store.deliveryAudit(since)).toEqual({
      since,
      unmatchedToolCalls: 1,
      runsWithoutStart: 1,
    });
    expect(store.deliveryAudit("2026-09-24T00:00:00.000Z")).toMatchObject({
      unmatchedToolCalls: 0,
      runsWithoutStart: 0,
    });
  });

  it("counts an open wait up to now while the run is active", () => {
    store.append(draft("session.started", {}, { minute: 0 }));
    store.append(draft("permission.requested", { reason: "permission" }, { minute: 20 }));
    // The clock is at 12:30, so the run has been waiting for 10 minutes.
    expect(store.runMetrics("run-1")?.waitingForHumanMs).toBe(600_000);
    store.append(draft("session.ended", {}, { minute: 25 }));
    expect(store.runMetrics("run-1")?.waitingForHumanMs).toBe(300_000);
  });

  it("stores harness snapshots as projections and blobs outside the log", () => {
    const sha = "a".repeat(64);
    store.append(
      draft("harness.snapshot", {
        snapshotId: "b".repeat(64),
        files: [{ path: "AGENTS.md", sha256: sha, size: 3 }],
      }),
    );
    expect(store.putBlobs([{ sha256: sha, size: 3, content: "hi\n" }])).toBe(1);
    expect(store.putBlobs([{ sha256: sha, size: 3, content: "hi\n" }])).toBe(0);
    store.rebuild();
    expect(store.blob(sha)).toBe("hi\n");
  });

  it("reopens tasks", () => {
    store.append(draft("session.started", {}));
    const user = { source: "user" as const, runId: undefined, taskId: "auto-run-1", minute: 1 };
    store.append(draft("task.accepted", {}, user));
    store.append(draft("task.reopened", {}, { ...user, minute: 2 }));
    expect(store.board("project-1")[0]?.column).toBe("needs_you");
  });
});
