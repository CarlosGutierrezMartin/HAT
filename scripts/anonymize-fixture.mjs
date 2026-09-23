#!/usr/bin/env node
// Anonymizes captured hook payloads before they are committed as fixtures.
//
// Usage: node scripts/anonymize-fixture.mjs <input.json> [from=to ...] > output.json
//
// - Session, prompt, tool-use and request IDs are replaced by stable fakes.
// - The working directory, home directory and temp paths are rewritten, also
//   inside strings such as tool commands.
// - Identity attributes (e-mail, account and organization IDs) are replaced.
// Review the output by hand before committing: this is a helper, not a
// guarantee.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const input = JSON.parse(readFileSync(process.argv[2], "utf8"));
const ids = new Map();
const fake = (kind, value) => {
  const key = `${kind}:${value}`;
  if (!ids.has(key)) {
    const n = String(ids.size + 1).padStart(12, "0");
    ids.set(
      key,
      kind === "uuid"
        ? `00000000-0000-4000-8000-${n}`
        : kind === "toolu"
          ? `toolu_fixture${n}`
          : `req_fixture${n}`,
    );
  }
  return ids.get(key);
};

const cwd = input.cwd ?? process.cwd();
// Claude Code names per-project folders after the path with separators and dots as "-".
const encode = (p) => p.replace(/[/\\._]/g, "-");
const extra = process.argv.slice(3).map((pair) => pair.split("=", 2));
const replacements = [
  [cwd, "/home/dev/project"],
  [encode(cwd), "-home-dev-project"],
  [homedir(), "/home/dev"],
  ["/root", "/home/dev"],
  [/\/tmp\/claude-\d+/g, "/tmp/claude-1000"],
  ...extra,
];
const IDENTITY_KEYS =
  /^(user\.(email|id|account_uuid|account_id)|organization\.id|ccr\.session\.id)$/;

function scrubString(s) {
  let out = s;
  // Paths first: they may contain IDs that are replaced below.
  for (const [from, to] of replacements) {
    out = typeof from === "string" ? out.split(from).join(to) : out.replace(from, to);
  }
  return out
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (m) =>
      fake("uuid", m),
    )
    .replace(/toolu_[A-Za-z0-9]+/g, (m) => fake("toolu", m))
    .replace(/req_[A-Za-z0-9]+/g, (m) => fake("req", m));
}

function walk(value, key) {
  if (typeof value === "string") {
    return key && IDENTITY_KEYS.test(key) ? "<redacted>" : scrubString(value);
  }
  if (Array.isArray(value)) return value.map((v) => walk(v));
  if (value && typeof value === "object") {
    // OTLP attributes: { key, value: { stringValue } }
    if (typeof value.key === "string" && value.value && IDENTITY_KEYS.test(value.key)) {
      return { key: value.key, value: { stringValue: "<redacted>" } };
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
  }
  return value;
}

process.stdout.write(`${JSON.stringify(walk(input), null, 2)}\n`);
