import { describe, expect, it } from "vitest";
import { EVENT_SCHEMA_VERSION, HAT_EVENT_TYPES } from "./index.ts";

describe("core", () => {
  it("starts the event schema at version 1", () => {
    expect(EVENT_SCHEMA_VERSION).toBe(1);
  });

  it("names every event type as domain.action with no duplicates", () => {
    for (const type of HAT_EVENT_TYPES) {
      expect(type).toMatch(/^[a-z]+\.[a-z]+$/);
    }
    expect(new Set(HAT_EVENT_TYPES).size).toBe(HAT_EVENT_TYPES.length);
  });
});
