#!/usr/bin/env node
// Standalone verifier for `hat export` files (brief §10, ADR 0004, ADR 0014).
//
// Usage: node verify-export.mjs events.jsonl
//
// Dependency-free on purpose, so anyone can audit an export without
// installing HAT: it only needs Node.js 18 or later. It re-implements, in
// under 100 lines, the rules HAT uses to build the chain:
//
//   hash = sha256(prevHash + JCS(event without "hash"))
//
// where JCS is the JSON Canonicalization Scheme (RFC 8785), the first
// prevHash is 64 zeros, and seq starts at 1 with no gaps.
//
// Exit codes: 0 chain intact, 1 chain broken, 2 usage or read error.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GENESIS_HASH = "0".repeat(64);

/** RFC 8785: ECMAScript primitive serialization, keys sorted by UTF-16 code units. */
function canonicalize(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (typeof value === "object") {
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(",")}}`;
  }
  throw new Error(`unsupported ${typeof value}`);
}

function eventHash(event) {
  const { hash: _ignored, ...rest } = event;
  return createHash("sha256")
    .update(event.prevHash + canonicalize(rest))
    .digest("hex");
}

/**
 * Splits a text stream on "\n" only. `readline` is not used because recent
 * Node.js versions also break lines on U+2028 and U+2029, which JSON allows
 * unescaped inside strings.
 */
async function* jsonLines(stream) {
  let buffer = "";
  for await (const chunk of stream) {
    buffer += chunk;
    let index = buffer.indexOf("\n");
    while (index >= 0) {
      yield buffer.slice(0, index).replace(/\r$/, "");
      buffer = buffer.slice(index + 1);
      index = buffer.indexOf("\n");
    }
  }
  if (buffer) yield buffer;
}

/** Verifies an async iterable of JSONL lines. Exported for tests. */
export async function verifyLines(lines) {
  let expectedSeq = 1;
  let prevHash = GENESIS_HASH;
  let count = 0;
  const broken = (seq, reason) => ({
    ok: false,
    count,
    headHash: prevHash,
    firstBreak: { seq, reason },
  });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return broken(expectedSeq, "malformed");
    }
    const seq = event?.seq;
    if (
      typeof seq !== "number" ||
      typeof event.prevHash !== "string" ||
      typeof event.hash !== "string"
    ) {
      return broken(typeof seq === "number" ? seq : expectedSeq, "malformed");
    }
    if (seq !== expectedSeq) return broken(expectedSeq, "seq-gap");
    if (event.prevHash !== prevHash) return broken(seq, "prev-hash-mismatch");
    let hash;
    try {
      hash = eventHash(event);
    } catch {
      return broken(seq, "malformed");
    }
    if (hash !== event.hash) return broken(seq, "hash-mismatch");
    prevHash = event.hash;
    expectedSeq++;
    count++;
  }
  return { ok: true, count, headHash: prevHash };
}

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: node verify-export.mjs <events.jsonl>");
    return 2;
  }
  const input = createReadStream(file, "utf8");
  const failed = new Promise((resolve) => input.once("error", resolve));
  const result = await Promise.race([
    verifyLines(jsonLines(input)),
    failed.then((error) => ({ error })),
  ]);
  if (result.error) {
    console.error(`Cannot read ${file}: ${result.error.message}`);
    return 2;
  }
  if (result.ok) {
    console.log(`OK: ${result.count} events, chain intact. Head hash: ${result.headHash}`);
    return 0;
  }
  console.error(
    `BROKEN at event #${result.firstBreak.seq} (${result.firstBreak.reason}). ` +
      `Events verified before it: ${result.count}.`,
  );
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
