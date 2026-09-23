import { createHash } from "node:crypto";
import { canonicalize } from "./jcs.ts";

/**
 * Hash chain (ADR 0004, ADR 0014). Node-only: imported through
 * `@hat/core/chain` so the browser bundle never pulls in `node:crypto`.
 */

/** `prevHash` of the first event in the log. */
export const GENESIS_HASH = "0".repeat(64);

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * `hash = sha256(prevHash + JCS(event without "hash"))`, where the event
 * already contains `prevHash` and `seq`.
 */
export function computeEventHash(event: { prevHash: string } & Record<string, unknown>): string {
  const { hash: _ignored, ...rest } = event;
  return sha256Hex(event.prevHash + canonicalize(rest));
}

export type ChainBreakReason = "seq-gap" | "prev-hash-mismatch" | "hash-mismatch" | "malformed";

export interface ChainBreak {
  seq: number;
  reason: ChainBreakReason;
}

export interface VerifyResult {
  ok: boolean;
  count: number;
  headHash: string;
  firstBreak?: ChainBreak;
}

/**
 * Walks events in `seq` order and reports the first break. Accepts any
 * iterable so the store can stream rows and `hat export` files can be checked
 * with the same code.
 */
export function verifyChain(events: Iterable<Record<string, unknown>>): VerifyResult {
  let expectedSeq = 1;
  let prevHash = GENESIS_HASH;
  let count = 0;
  for (const event of events) {
    const seq = event.seq;
    if (
      typeof seq !== "number" ||
      typeof event.prevHash !== "string" ||
      typeof event.hash !== "string"
    ) {
      return broken(count, prevHash, typeof seq === "number" ? seq : expectedSeq, "malformed");
    }
    if (seq !== expectedSeq) {
      return broken(count, prevHash, expectedSeq, "seq-gap");
    }
    if (event.prevHash !== prevHash) {
      return broken(count, prevHash, seq, "prev-hash-mismatch");
    }
    if (computeEventHash(event as { prevHash: string }) !== event.hash) {
      return broken(count, prevHash, seq, "hash-mismatch");
    }
    prevHash = event.hash;
    expectedSeq++;
    count++;
  }
  return { ok: true, count, headHash: prevHash };
}

function broken(
  count: number,
  headHash: string,
  seq: number,
  reason: ChainBreakReason,
): VerifyResult {
  return { ok: false, count, headHash, firstBreak: { seq, reason } };
}
