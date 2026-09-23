import { EVENT_SOURCES } from "@hat/core";
import { describe, expect, it } from "vitest";
import { adapter } from "./index.ts";

describe("claude-code adapter", () => {
  it("uses an id that is a valid event source", () => {
    expect(EVENT_SOURCES).toContain(adapter.id);
  });
});
