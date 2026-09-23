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

describe("sha256Hex on bytes", () => {
  it("matches node:crypto for a 300 KiB buffer", () => {
    const bytes = new Uint8Array(300 * 1024).map((_, i) => (i * 31) % 256);
    expect(sha256Hex(bytes)).toBe(createHash("sha256").update(bytes).digest("hex"));
  });
});
