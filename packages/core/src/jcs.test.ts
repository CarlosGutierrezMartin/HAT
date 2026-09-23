import { describe, expect, it } from "vitest";
import { CanonicalizationError, canonicalize } from "./jcs.ts";

describe("canonicalize (RFC 8785)", () => {
  it("matches the reference example of the JCS repository", () => {
    // Input and expected output from https://github.com/cyberphone/json-canonicalization
    const input = JSON.parse(
      '{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],' +
        '"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/",' +
        '"literals":[null,true,false]}',
    );
    expect(canonicalize(input)).toBe(
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],' +
        '"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
    );
  });

  it("sorts keys by UTF-16 code units, recursively", () => {
    expect(canonicalize({ b: 1, a: { d: 2, c: 3 }, "€": 0, "😀": 0 })).toBe(
      '{"a":{"c":3,"d":2},"b":1,"€":0,"😀":0}',
    );
  });

  it("keeps array order and omits undefined properties", () => {
    expect(canonicalize({ x: [3, 1, 2], y: undefined })).toBe('{"x":[3,1,2]}');
  });

  it.each([
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
    [BigInt(1)],
    [[undefined]],
    [new Date(0)],
    [() => 1],
  ])("rejects %s", (value) => {
    expect(() => canonicalize(value)).toThrow(CanonicalizationError);
  });
});
