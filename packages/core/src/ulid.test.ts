import { describe, expect, it } from "vitest";
import { decodeTime, encodeTime, monotonicUlid, ULID_PATTERN, ulid } from "./ulid.ts";

describe("ulid", () => {
  it("produces 26-character Crockford base32 IDs", () => {
    expect(ulid()).toMatch(ULID_PATTERN);
  });

  it("encodes the timestamp as in the spec example", () => {
    // Example from the reference implementation: https://github.com/ulid/javascript
    expect(encodeTime(1469918176385)).toBe("01ARYZ6S41");
    expect(decodeTime("01ARYZ6S41TSV4RRFFQ69G5FAV")).toBe(1469918176385);
  });

  it("is monotonic within the same millisecond", () => {
    const next = monotonicUlid();
    const ids = Array.from({ length: 1000 }, () => next(1_700_000_000_000));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sorts by time across milliseconds", () => {
    const next = monotonicUlid();
    const a = next(1_700_000_000_000);
    const b = next(1_700_000_000_001);
    expect(a < b).toBe(true);
  });
});

describe("ulid monotonic overflow semantics", () => {
  it("increments the random part like the spec example (…VRZ -> …VS0)", () => {
    // https://github.com/ulid/spec#monotonicity
    const digits = "ACTAV9WEVGEMMVRZ";
    const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const bytes = Uint8Array.from(digits, (c) => alphabet.indexOf(c));
    const next = monotonicUlid(() => bytes);
    const t = 1_500_000_000_000;
    expect(next(t).slice(10)).toBe("ACTAV9WEVGEMMVRZ");
    expect(next(t).slice(10)).toBe("ACTAV9WEVGEMMVS0");
  });
});
