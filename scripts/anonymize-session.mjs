#!/usr/bin/env node
// Turns a real Claude Code transcript or Codex rollout into a fixture that keeps
// its structure and drops its content (docs/contributing-fixtures.md).
//
//   node scripts/anonymize-session.mjs <in.jsonl> <out.jsonl> [--max-lines N]
//
// Kept as-is: record kinds, roles, tool names, models, agent versions, enums,
// numbers and booleans. Replaced: every other string. IDs map to stable fakes so
// references between records still match; timestamps move to 2026-01-01 keeping
// their spacing; paths become /home/user/project/...
// Review the output before committing it: this script is a safety net, not a guarantee.
import { readFileSync, writeFileSync } from "node:fs";

const KEEP = new Set([
  "type",
  "subtype",
  "role",
  "name",
  "model",
  "requestedModel",
  "version",
  "cli_version",
  "stop_reason",
  "permissionMode",
  "promptSource",
  "turnOrigin",
  "entrypoint",
  "userType",
  "load_reason",
  "memory_type",
  "status",
  "phase",
  "originator",
  "thread_source",
  "model_provider",
  "history_mode",
  "operation",
  "decision",
  "reason",
  "effort",
  "approval_policy",
  "agentType",
  "level",
  "service_tier",
  "kind",
  "trigger",
  "source",
]);
// An ID needs a known prefix followed by a long token, so field names such as
// `call_id` are never mistaken for IDs.
const ID =
  /^(toolu_|call_|req_|msg_|resp_|srvtoolu_)[A-Za-z0-9]{8,}$|^[0-9a-f]{8}-[0-9a-f]{4}-|^[0-9a-f]{24,}$/i;
const PATH = /(?:[A-Za-z]:\\|\/)(?:Users|home)[\\/][^\s"']+/g;

const [input, output, ...rest] = process.argv.slice(2);
if (!input || !output) {
  console.error("usage: anonymize-session.mjs <in.jsonl> <out.jsonl> [--max-lines N]");
  process.exit(2);
}
const maxIndex = rest.indexOf("--max-lines");
const maxLines = maxIndex >= 0 ? Number(rest[maxIndex + 1]) : Number.POSITIVE_INFINITY;

const ids = new Map();
const paths = new Map();
// Object keys can be paths too (Claude Code trackedFileBackups, Codex FileChange.changes).
const fakeKey = (key) => {
  if (ID.test(key)) return fakeId(key);
  if (!/^(?:[A-Za-z]:\\|\/)/.test(key)) return key;
  if (!paths.has(key)) paths.set(key, `/home/user/project/file-${paths.size + 1}`);
  return paths.get(key);
};
const fakeId = (value) => {
  if (!ids.has(value)) {
    const n = String(ids.size + 1).padStart(12, "0");
    const prefix = /^[a-z]+_/i.exec(value)?.[0] ?? "";
    ids.set(value, prefix ? `${prefix}fixture${n}` : `00000000-0000-4000-8000-${n}`);
  }
  return ids.get(value);
};
let shift;
const time = (value) => {
  const ms = Date.parse(value);
  shift ??= Date.parse("2026-01-01T00:00:00.000Z") - ms;
  return new Date(ms + shift).toISOString();
};

function mask(value, key) {
  if (typeof value === "string") {
    if (key === "timestamp" || /^\d{4}-\d{2}-\d{2}T/.test(value)) {
      return Number.isNaN(Date.parse(value)) ? value : time(value);
    }
    if (ID.test(value)) return fakeId(value);
    if (KEEP.has(key) && value.length <= 80 && !PATH.test(value)) return value;
    PATH.lastIndex = 0;
    if (/^(?:[A-Za-z]:\\|\/)(?:Users|home)[\\/]/.test(value)) return "/home/user/project";
    return `text-${value.length}`;
  }
  if (Array.isArray(value)) return value.map((v) => mask(v, key));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [fakeKey(k), mask(v, k)]));
  }
  return value;
}

const lines = readFileSync(input, "utf8").split("\n").filter(Boolean).slice(0, maxLines);
writeFileSync(output, `${lines.map((l) => JSON.stringify(mask(JSON.parse(l), ""))).join("\n")}\n`);
console.log(`${output}: ${lines.length} records, ${ids.size} IDs replaced`);
