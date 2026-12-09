import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventStore } from "./event-store.ts";
import { draft } from "./test-helpers.ts";

const SINCE = "2026-01-01T00:00:00.000Z";

describe("recurring failures", () => {
  let store: EventStore;
  beforeEach(() => {
    store = EventStore.open(":memory:");
  });
  afterEach(() => store.close());

  const run = (runId: string, harness: string, minute: number, errors: string[]) => {
    store.append(draft("session.started", { harnessSnapshotId: harness }, { runId, minute }));
    for (const [i, error] of errors.entries()) {
      store.append(
        draft("tool.failed", { toolName: "Bash", error }, { runId, minute: minute + i + 1 }),
      );
    }
  };

  it("groups failures by signature across runs and relates them to the harness", () => {
    const h1 = "a".repeat(64);
    const h2 = "b".repeat(64);
    run("run-1", h1, 0, ["Exit code 1\nENOENT: no such file '/a/b.json'", "Permission denied"]);
    run("run-2", h1, 10, ["Exit code 1\nENOENT: no such file '/c/d.json'"]);
    run("run-3", h2, 20, ["Exit code 2\nENOENT: no such file '/e.json'", "Permission denied"]);
    run("run-4", h2, 30, ["one-off failure"]);
    store.append(
      draft("tool.failed", { toolName: "Bash", isInterrupt: true }, { runId: "run-4", minute: 35 }),
    );

    const patterns = store.recurringFailures("project-1", { since: SINCE });
    expect(patterns).toHaveLength(2);
    expect(patterns[0]).toMatchObject({
      toolName: "Bash",
      pattern: "Exit code <n> | ENOENT: no such file <str>",
      occurrences: 3,
      runs: 3,
      lastRunId: "run-3",
      harnessVersions: 2,
      onCurrentHarness: true,
    });
    expect(patterns[1]).toMatchObject({ pattern: "Permission denied", runs: 2 });
  });

  it("shows when a failure has not come back since the harness changed", () => {
    const h1 = "a".repeat(64);
    run("run-1", h1, 0, ["flaky test timed out after 5000ms"]);
    run("run-2", h1, 10, ["flaky test timed out after 6000ms"]);
    run("run-3", "c".repeat(64), 20, []);
    const [pattern] = store.recurringFailures("project-1", { since: SINCE });
    expect(pattern).toMatchObject({ runs: 2, harnessVersions: 1, onCurrentHarness: false });
  });

  it("respects the time window and reports null without harness snapshots", () => {
    for (const runId of ["run-1", "run-2"]) {
      store.append(draft("tool.failed", { toolName: "Read", error: "File not found" }, { runId }));
    }
    expect(store.recurringFailures("project-1", { since: SINCE })[0]?.onCurrentHarness).toBeNull();
    expect(store.recurringFailures("project-1", { since: "2027-01-01T00:00:00.000Z" })).toEqual([]);
  });
});
