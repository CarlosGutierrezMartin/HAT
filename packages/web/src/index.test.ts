import { describe, expect, it } from "vitest";
import { DENSITIES, THEMES } from "./index.ts";

describe("web preferences", () => {
  it("offers light, dark and system themes", () => {
    expect(THEMES).toEqual(["light", "dark", "system"]);
  });

  it("offers comfortable and compact densities", () => {
    expect(DENSITIES).toEqual(["comfortable", "compact"]);
  });
});
