import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "./sha256.ts";

describe("sha256Hex", () => {
  it.each([
    "",
    "abc",
    "remote:github.com/acme/widget",
    "ñ😀",
    "x".repeat(55),
    "x".repeat(56),
    "y".repeat(1000),
  ])("matches node:crypto for %j", (text) => {
    expect(sha256Hex(text)).toBe(createHash("sha256").update(text).digest("hex"));
  });
});
