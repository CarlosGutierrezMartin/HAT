import { describe, expect, it } from "vitest";
import { DEFAULT_HOST, DEFAULT_PORT } from "./index.ts";

describe("server defaults", () => {
  it("binds to loopback only", () => {
    expect(DEFAULT_HOST).toBe("127.0.0.1");
  });

  it("uses an unprivileged port", () => {
    expect(DEFAULT_PORT).toBeGreaterThan(1024);
    expect(DEFAULT_PORT).toBeLessThan(65536);
  });
});
