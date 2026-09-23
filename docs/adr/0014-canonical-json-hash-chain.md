---
status: accepted
date: 2026-09-23
---

# Hash chain over RFC 8785 canonical JSON, with a gap-free sequence number

## Context and Problem Statement

The brief defines `hash = sha256(prevHash + canonical JSON of the event without hash)` but not which canonical form. For `hat export` to be verifiable outside HAT, the canonicalization must be a published standard that other languages implement. Events captured by async hooks may also arrive out of order (ADR 0015), so the log needs an explicit position.

## Considered Options

* RFC 8785, JSON Canonicalization Scheme (JCS)
* Ad-hoc canonical form (sorted keys with `JSON.stringify`)
* Binary encodings (CBOR deterministic encoding)

## Decision Outcome

Chosen option: "RFC 8785 (JCS)", because it is a published standard with implementations in many languages, and for HAT's data it matches ECMAScript's own `JSON.stringify` output for primitives, so a small in-house implementation is enough and is tested against the RFC's reference examples.

Chain format (event schema v1):

* `seq`: integer assigned by the server, starting at 1, gap-free, strictly increasing. **Added to the envelope** and covered by the hash. It is the chain position and the SSE event id (`Last-Event-ID` resumes a stream).
* `prevHash`: `hash` of the event with `seq - 1`; for `seq = 1`, 64 zeros.
* `hash = hex(sha256(UTF-8(prevHash + JCS(event without "hash"))))`, as in the brief.
* Events must be plain JSON: no `undefined` inside arrays, no `NaN`/`Infinity`, no BigInt. Numbers are IEEE-754 doubles, as JCS assumes; object properties whose value is `undefined` are omitted, like `JSON.stringify`.
* `occurredAt` is stamped by the hook (agents send no timestamp); `receivedAt` and `seq` by the server. The timeline sorts by `(occurredAt, seq)`; the audit order is `seq`.

`turn.interrupted` is added to the v1 type list (spike S1). No events have been stored yet, so this does not need a version bump.

### Consequences

* Good, because anyone can verify an export with an off-the-shelf JCS library and sha256.
* Good, because gaps or reordering are detectable from `seq` alone.
* Bad, because integers above 2^53 lose precision (as in any JavaScript JSON); HAT's own fields use integer milliseconds and counts well below that.

## More Information

* JCS reference repository (points to RFC 8785): https://github.com/cyberphone/json-canonicalization
* Brief §9 and §10
