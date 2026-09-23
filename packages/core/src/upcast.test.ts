import { describe, expect, it } from "vitest";
import { UpcastError, upcast } from "./upcast.ts";

describe("upcast", () => {
  it("returns current-version events unchanged", () => {
    const event = { schemaVersion: 1, type: "session.started" };
    expect(upcast(event)).toBe(event);
  });

  it("applies each step in order", () => {
    const upcasters = {
      1: (e: Record<string, unknown>) => ({ ...e, renamed: e.old, old: undefined }),
      2: (e: Record<string, unknown>) => ({ ...e, extra: true }),
    };
    expect(upcast({ schemaVersion: 1, old: "x" }, upcasters, 3)).toEqual({
      schemaVersion: 3,
      renamed: "x",
      old: undefined,
      extra: true,
    });
  });

  it("rejects events from the future and missing steps", () => {
    expect(() => upcast({ schemaVersion: 2 })).toThrow(UpcastError);
    expect(() => upcast({ schemaVersion: 1 }, {}, 2)).toThrow(UpcastError);
    expect(() => upcast({})).toThrow(UpcastError);
  });
});
