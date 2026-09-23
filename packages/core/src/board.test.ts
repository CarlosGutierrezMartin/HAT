import { describe, expect, it } from "vitest";
import { boardColumn } from "./board.ts";

const now = new Date("2026-09-23T12:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();

describe("boardColumn", () => {
  it("puts tasks without runs in the backlog", () => {
    expect(boardColumn({}, now)).toBe("backlog");
  });

  it("lets human decisions win", () => {
    const latestRun = { signal: "active" as const, lastEventAt: minutesAgo(1) };
    expect(boardColumn({ acceptedAt: minutesAgo(0), latestRun }, now)).toBe("done");
    expect(boardColumn({ droppedAt: minutesAgo(0), latestRun }, now)).toBe("dropped");
  });

  it.each([
    ["waiting", 1, "needs_you"],
    ["failed", 1, "dropped"],
    ["stopped", 1, "review"],
    ["interrupted", 1, "review"],
    ["ended", 1, "review"],
    ["active", 1, "working"],
    ["active", 11, "needs_you"],
  ] as const)("maps a %s run (%i min ago) to %s", (signal, ago, column) => {
    expect(boardColumn({ latestRun: { signal, lastEventAt: minutesAgo(ago) } }, now)).toBe(column);
  });

  it("honours custom thresholds", () => {
    const task = { latestRun: { signal: "active" as const, lastEventAt: minutesAgo(11) } };
    expect(boardColumn(task, now, { staleAfterMinutes: 30 })).toBe("working");
  });
});
