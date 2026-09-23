import { isAbsolute, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveHatHome } from "./index.ts";

describe("resolveHatHome", () => {
  it("defaults to ~/.hat", () => {
    const home = resolve("some-home");
    expect(resolveHatHome({}, home)).toBe(join(home, ".hat"));
  });

  it("honours HAT_HOME and makes it absolute", () => {
    const result = resolveHatHome({ HAT_HOME: "custom-hat" }, resolve("ignored"));
    expect(isAbsolute(result)).toBe(true);
    expect(result).toBe(resolve("custom-hat"));
  });

  it("ignores a blank HAT_HOME", () => {
    const home = resolve("some-home");
    expect(resolveHatHome({ HAT_HOME: "  " }, home)).toBe(join(home, ".hat"));
  });
});
