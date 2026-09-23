import { describe, expect, it } from "vitest";
import { computeEventHash, GENESIS_HASH, sha256Hex, verifyChain } from "./chain.ts";

function buildChain(n: number): Record<string, unknown>[] {
  const events: Record<string, unknown>[] = [];
  let prevHash = GENESIS_HASH;
  for (let seq = 1; seq <= n; seq++) {
    const event: Record<string, unknown> = {
      seq,
      prevHash,
      type: "tool.completed",
      payload: { toolName: "Bash", durationMs: seq * 10 },
    };
    event.hash = computeEventHash(event as { prevHash: string });
    prevHash = event.hash as string;
    events.push(event);
  }
  return events;
}

describe("hash chain", () => {
  it("hashes prevHash + canonical JSON without the hash field", () => {
    const event = { seq: 1, prevHash: GENESIS_HASH, b: 2, a: 1 };
    expect(computeEventHash(event)).toBe(
      sha256Hex(`${GENESIS_HASH}{"a":1,"b":2,"prevHash":"${GENESIS_HASH}","seq":1}`),
    );
    expect(computeEventHash({ ...event, hash: "ignored" })).toBe(computeEventHash(event));
  });

  it("verifies an intact chain", () => {
    const events = buildChain(50);
    expect(verifyChain(events)).toEqual({ ok: true, count: 50, headHash: events[49]?.hash });
  });

  it("verifies an empty chain", () => {
    expect(verifyChain([])).toEqual({ ok: true, count: 0, headHash: GENESIS_HASH });
  });

  it("detects a tampered payload", () => {
    const events = buildChain(10);
    (events[4] as { payload: { durationMs: number } }).payload.durationMs = 1;
    expect(verifyChain(events).firstBreak).toEqual({ seq: 5, reason: "hash-mismatch" });
  });

  it("detects a tampered event whose hash was recomputed", () => {
    const events = buildChain(10);
    const target = events[4] as Record<string, unknown> & { prevHash: string };
    (target.payload as { durationMs: number }).durationMs = 1;
    target.hash = computeEventHash(target);
    expect(verifyChain(events).firstBreak).toEqual({ seq: 6, reason: "prev-hash-mismatch" });
  });

  it("detects a deleted event", () => {
    const events = buildChain(10);
    events.splice(3, 1);
    expect(verifyChain(events).firstBreak).toEqual({ seq: 4, reason: "seq-gap" });
  });

  it("detects reordering", () => {
    const events = buildChain(10);
    const [a, b] = [events[2], events[3]] as [Record<string, unknown>, Record<string, unknown>];
    events[2] = b;
    events[3] = a;
    expect(verifyChain(events).firstBreak).toEqual({ seq: 3, reason: "seq-gap" });
  });
});
