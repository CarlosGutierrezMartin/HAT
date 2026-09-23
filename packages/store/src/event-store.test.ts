import { join } from "node:path";
import { GENESIS_HASH, verifyChain } from "@hat/core/chain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventStore } from "./event-store.ts";
import { openDatabase } from "./sqlite.ts";
import { draft, tempDir } from "./test-helpers.ts";

const clock = () => new Date("2026-09-23T12:05:00.000Z");

describe("EventStore log", () => {
  let store: EventStore;
  beforeEach(() => {
    store = EventStore.open(":memory:", { now: clock });
  });
  afterEach(() => store.close());

  it("assigns seq, receivedAt and a chained hash", () => {
    const a = store.append(draft("session.started", {})).event;
    const b = store.append(draft("prompt.submitted", { prompt: "hi" })).event;
    expect([a.seq, b.seq]).toEqual([1, 2]);
    expect(a.prevHash).toBe(GENESIS_HASH);
    expect(b.prevHash).toBe(a.hash);
    expect(a.receivedAt).toBe("2026-09-23T12:05:00.000Z");
    expect(store.head()).toEqual({ seq: 2, hash: b.hash });
    expect(store.verify()).toMatchObject({ ok: true, count: 2, headHash: b.hash });
  });

  it("is idempotent on event id (spool replay)", () => {
    const input = draft("session.started", {});
    const first = store.append(input);
    const second = store.append(input);
    expect(second).toEqual({ event: first.event, duplicate: true });
    expect(store.head().seq).toBe(1);
  });

  it("rejects invalid drafts without touching the log", () => {
    expect(() => store.append({ ...draft("session.started", {}), type: "nope" })).toThrow();
    expect(() => store.append(draft("task.created", { title: "x" }, { runId: undefined }))).toThrow(
      /missing a required ID/,
    );
    expect(store.head().seq).toBe(0);
  });

  it("refuses UPDATE and DELETE on the log", () => {
    store.append(draft("session.started", {}));
    const { dir, cleanup } = tempDir();
    try {
      const path = join(dir, "hat.db");
      const fileStore = EventStore.open(path);
      fileStore.append(draft("session.started", {}));
      fileStore.close();
      const db = openDatabase(path);
      expect(() => db.exec("UPDATE events SET type = 'x'")).toThrow(/append-only/);
      expect(() => db.exec("DELETE FROM events")).toThrow(/append-only/);
      db.close();
    } finally {
      cleanup();
    }
  });

  it("exports events that verify outside the store", () => {
    for (let i = 0; i < 5; i++) {
      store.append(draft("tool.started", { toolName: "Bash" }, { minute: i }));
    }
    const exported = [...store.iterate()].map((e) => JSON.parse(JSON.stringify(e)));
    expect(verifyChain(exported)).toMatchObject({ ok: true, count: 5 });
  });
});

describe("EventStore on disk", () => {
  let dir: string;
  let cleanup: () => void;
  beforeEach(() => {
    ({ dir, cleanup } = tempDir());
  });
  afterEach(() => cleanup());

  it("persists across reopen and migrates idempotently", () => {
    const path = join(dir, "hat.db");
    const first = EventStore.open(path);
    first.append(draft("session.started", {}));
    first.close();
    const second = EventStore.open(path);
    expect(second.head().seq).toBe(1);
    expect(second.verify().ok).toBe(true);
    second.close();
  });

  it("detects tampering done behind the store's back", () => {
    const path = join(dir, "hat.db");
    const store = EventStore.open(path);
    for (let i = 0; i < 5; i++) {
      store.append(draft("tool.completed", { toolName: "Bash", durationMs: i }, { minute: i }));
    }
    store.close();

    const db = openDatabase(path);
    db.exec("DROP TRIGGER events_append_only_update");
    db.exec(
      `UPDATE events SET body = replace(body, '"durationMs":3', '"durationMs":0') WHERE seq = 4`,
    );
    db.close();

    const reopened = EventStore.open(path);
    expect(reopened.verify()).toMatchObject({
      ok: false,
      count: 3,
      firstBreak: { seq: 4, reason: "hash-mismatch" },
    });
    reopened.close();
  });
});
