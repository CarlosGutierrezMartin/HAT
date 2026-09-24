---
status: "accepted"
date: 2026-09-24
---

# Anchor the hash chain outside the database, with optional signatures

## Context and Problem Statement

The hash chain (ADR 0004, ADR 0014) detects an event edited or removed in
the middle of the log. It cannot detect someone who rewrites the **whole**
database with a new, internally consistent chain, because nothing outside
the database remembers what the head used to be. Signing with a key stored
next to the database does not fix this on its own: anyone who can rewrite
the file can also read the key.

## Considered Options

1. Keep the plain chain and document the limit.
2. **Anchors**: record `{seq, hash, at}` checkpoints in an append-only file
   outside the database, and optionally sign them with a local Ed25519 key so
   exports shared with others can be attributed.
3. Publish head hashes to an external service (a transparency log or a
   timestamping authority).

## Decision Outcome

Chosen option: **2**. It stays local-first (brief §2.3), costs almost
nothing, and makes a whole-database rewrite detectable as long as the anchors
file, or a copy of it, survives.

- The server appends an anchor to `~/.hat/anchors.jsonl` every 1,000 events
  and at shutdown. `hat verify --anchor` adds one on demand.
- `hat verify` checks that every anchor's `(seq, hash)` still exists in the
  chain.
- If a signing key exists (`~/.hat/signing.key`, Ed25519 from `node:crypto`,
  file mode 0600), anchors are signed. `hat export` includes the anchors and
  the public key, and the standalone verifier checks both.
- Users who want stronger guarantees can copy `anchors.jsonl` somewhere else
  (for example a Git note or a backup). The guide explains this; HAT never
  sends it anywhere.

Option 3 was rejected for v0.1 because it sends data off the machine, which
brief §13 forbids without explicit action.

### Consequences

* Good, because a rewritten database no longer verifies against earlier
  anchors.
* Good, because signed exports let a reviewer check who produced them.
* Bad, because an attacker who controls the whole home directory can still
  rewrite both files. Only an anchor kept elsewhere protects against that, and
  the documentation must say so plainly.

## More Information

- ADR 0004, ADR 0014; brief §10 (audit) and §13 (privacy).
- Node.js `crypto.generateKeyPairSync('ed25519')`, `crypto.sign`,
  `crypto.verify`: https://nodejs.org/api/crypto.html.
