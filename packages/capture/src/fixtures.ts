import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { homePath } from "@hat/core/home";
import { redactString } from "@hat/core/redact";

/**
 * Fixture capture (docs/contributing-fixtures.md). With `captureFixtures` on,
 * the hook saves each raw payload; `hat fixtures anonymize` turns them into
 * committable fixtures. Anonymizing is a helper, not a guarantee: review the
 * output by hand before committing.
 */

/** Saves a raw hook payload to `~/.hat/fixtures/<agent>/`. Returns the file path. */
export function saveRawFixture(
  home: string,
  agent: string,
  nativeEvent: string,
  payload: unknown,
  id: string,
  platform: string = process.platform,
): string {
  const root = homePath(home, "fixtures");
  const dir = join(root, safeName(agent));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(root, 0o700);
  } catch {
    // Best effort; Windows ignores POSIX modes.
  }
  const path = join(dir, `${safeName(platform)}-${safeName(nativeEvent)}-${id}.json`);
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  return path;
}

const safeName = (s: string) => s.replace(/[^A-Za-z0-9_.-]/g, "_") || "unknown";

export interface AnonymizeOptions {
  /** The session's working directory; defaults to the payload's `cwd`. */
  cwd?: string;
  /** The user's home directory. */
  home?: string;
  /** Extra literal replacements. */
  replacements?: readonly (readonly [string, string])[];
}

const IDENTITY_KEYS =
  /^(user\.(email|id|account_uuid|account_id)|organization\.id|ccr\.session\.id)$/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Replaces paths, IDs, identity attributes, e-mails and secrets with stable fakes. */
export function anonymizePayload(input: unknown, options: AnonymizeOptions = {}): unknown {
  const ids = new Map<string, string>();
  const fake = (kind: "uuid" | "toolu" | "req", value: string) => {
    const key = `${kind}:${value}`;
    let out = ids.get(key);
    if (!out) {
      const n = String(ids.size + 1).padStart(12, "0");
      out =
        kind === "uuid"
          ? `00000000-0000-4000-8000-${n}`
          : kind === "toolu"
            ? `toolu_fixture${n}`
            : `req_fixture${n}`;
      ids.set(key, out);
    }
    return out;
  };
  const payloadCwd =
    input && typeof input === "object" && typeof (input as { cwd?: unknown }).cwd === "string"
      ? (input as { cwd: string }).cwd
      : undefined;
  const cwd = options.cwd ?? payloadCwd;
  const userHome = options.home ?? homedir();
  // Claude Code names per-project folders after the path with separators and dots as "-".
  const encode = (p: string) => p.replace(/[/\\._:]/g, "-");
  const literal: [string, string][] = [];
  if (cwd) literal.push([cwd, "/home/dev/project"], [encode(cwd), "-home-dev-project"]);
  literal.push([userHome, "/home/dev"], [encode(userHome), "-home-dev"]);
  for (const [from, to] of options.replacements ?? []) literal.push([from, to]);
  // Longest first, so a project path inside the home directory keeps its own fake.
  literal.sort((a, b) => b[0].length - a[0].length);

  const scrub = (s: string): string => {
    let out = s;
    for (const [from, to] of literal) if (from) out = out.split(from).join(to);
    out = out
      .replace(/\/tmp\/claude-\d+/g, "/tmp/claude-1000")
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (m) =>
        fake("uuid", m),
      )
      .replace(/toolu_[A-Za-z0-9]+/g, (m) => fake("toolu", m))
      .replace(/req_[A-Za-z0-9]+/g, (m) => fake("req", m))
      .replace(EMAIL, "dev@example.com");
    return redactString(out).value;
  };

  const walk = (value: unknown, key?: string): unknown => {
    if (typeof value === "string") {
      return key && IDENTITY_KEYS.test(key) ? "<redacted>" : scrub(value);
    }
    if (Array.isArray(value)) return value.map((v) => walk(v));
    if (value && typeof value === "object") {
      const obj = value as Record<string, unknown>;
      // OTLP attributes: { key, value: { stringValue } }
      if (typeof obj.key === "string" && obj.value && IDENTITY_KEYS.test(obj.key)) {
        return { key: obj.key, value: { stringValue: "<redacted>" } };
      }
      return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, walk(v, k)]));
    }
    return value;
  };
  return walk(input);
}

export interface AnonymizeResult {
  written: string[];
  /** Native events captured per agent. */
  captured: Record<string, string[]>;
}

/**
 * Anonymizes every raw fixture under `~/.hat/fixtures/` into `outDir/<agent>/`,
 * keeping the file names. Never modifies the raw captures.
 */
export function anonymizeCaptured(
  home: string,
  outDir: string,
  options: Omit<AnonymizeOptions, "cwd"> = {},
): AnonymizeResult {
  const root = homePath(home, "fixtures");
  const result: AnonymizeResult = { written: [], captured: {} };
  let agents: string[] = [];
  try {
    agents = readdirSync(root);
  } catch {
    return result;
  }
  for (const agent of agents.sort()) {
    let files: string[] = [];
    try {
      files = readdirSync(join(root, agent)).filter((f) => f.endsWith(".json"));
    } catch {
      continue;
    }
    const events = new Set<string>();
    for (const file of files.sort()) {
      const raw = JSON.parse(readFileSync(join(root, agent, file), "utf8")) as unknown;
      const event = /^[^-]+-(.+)-[0-9A-HJKMNP-TV-Z]{26}\.json$/.exec(file)?.[1];
      if (event) events.add(event);
      const dir = join(outDir, agent);
      mkdirSync(dir, { recursive: true });
      const path = join(dir, file);
      writeFileSync(path, `${JSON.stringify(anonymizePayload(raw, options), null, 2)}\n`);
      result.written.push(path);
    }
    result.captured[agent] = [...events].sort();
  }
  return result;
}
