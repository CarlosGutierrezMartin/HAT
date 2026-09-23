// Store and pipeline benchmark with a realistic workload.
//
// Payloads are synthesized from bench/data/session-profile.json: the event mix
// and payload sizes of a real Claude Code session, applied to the real
// fixtures as templates. Each payload goes through the production pipeline
// (normalize -> capture level -> redaction -> hash chain -> SQLite on disk).
//
// Usage: node bench/store.ts [events=20000] [--json out.json]
// Requires Node >= 22.18 (runs TypeScript sources directly).
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { arch, cpus, platform, tmpdir } from "node:os";
import { join } from "node:path";
import { buildBatch } from "../packages/capture/src/index.ts";
import type { HatEventDraft } from "../packages/core/src/index.ts";
import { EventStore } from "../packages/store/src/index.ts";

const root = join(import.meta.dirname, "..");
const args = process.argv.slice(2);
const total = Number(args.find((a) => /^\d+$/.test(a)) ?? 20000);
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined;

type ProfileEvent = { event: string; bytes: number };
const profile = JSON.parse(readFileSync(join(root, "bench/data/session-profile.json"), "utf8")) as {
  durationHours: number;
  events: ProfileEvent[];
};
const template = (name: string) =>
  JSON.parse(readFileSync(join(root, "fixtures/claude-code", `${name}.json`), "utf8")) as Record<
    string,
    unknown
  >;
const TEMPLATES: Record<string, Record<string, unknown>> = Object.fromEntries(
  [
    "PreToolUse",
    "PostToolUse",
    "UserPromptSubmit",
    "SubagentStart",
    "SubagentStop",
    "Stop",
    "SessionStart",
  ].map((n) => [n, template(n)]),
);
const LINE =
  "export function handler(req, res) { return res.json({ ok: true, items: [1, 2, 3] }); }\n";
const filler = (n: number) => LINE.repeat(Math.ceil(n / LINE.length)).slice(0, Math.max(0, n));

/** Pads the content fields of a real template until the payload has the target size. */
function synthesize(e: ProfileEvent, i: number): Record<string, unknown> {
  const p = structuredClone(TEMPLATES[e.event] ?? TEMPLATES.PreToolUse) as Record<string, unknown>;
  p.cwd = root;
  p.session_id = `bench-run-${Math.floor(i / 400)}`;
  p.tool_use_id = `toolu_bench${i}`;
  const base = JSON.stringify(p).length;
  const pad = e.bytes - base;
  if (pad > 0) {
    if (e.event === "PostToolUse")
      p.tool_response = { stdout: filler(pad), stderr: "", interrupted: false };
    else if (e.event === "PreToolUse")
      p.tool_input = { command: filler(pad), description: "bench" };
    else if (e.event === "UserPromptSubmit") p.prompt = filler(pad);
    else p.last_assistant_message = filler(pad);
  }
  return p;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

async function scenario(level: "minimal" | "metadata" | "full", n: number) {
  const home = mkdtempSync(join(tmpdir(), "hat-bench-store-"));
  writeFileSync(join(home, "config.json"), JSON.stringify({ captureLevel: level }));
  const dbPath = join(home, "hat.db");
  const store = EventStore.open(dbPath);
  let rawBytes = 0;
  let pipelineMs = 0;
  let appendMs = 0;
  for (let i = 0; i < n; i++) {
    const e = profile.events[i % profile.events.length] as ProfileEvent;
    const payload = synthesize(e, i);
    rawBytes += JSON.stringify(payload).length;
    const t0 = performance.now();
    const batch = buildBatch(
      "claude-code",
      e.event,
      payload,
      { env: { HAT_HOME: home }, stdin: "" },
      home,
    );
    const t1 = performance.now();
    for (const draft of batch?.events ?? []) store.append(draft as HatEventDraft);
    appendMs += performance.now() - t1;
    pipelineMs += t1 - t0;
  }
  const count = store.head().seq;
  let t = performance.now();
  const verified = store.verify();
  const verifyMs = performance.now() - t;
  t = performance.now();
  store.rebuild();
  const rebuildMs = performance.now() - t;
  const project = store.projects()[0]?.id ?? "";
  t = performance.now();
  for (let i = 0; i < 20; i++) store.board(project);
  const boardMs = (performance.now() - t) / 20;
  t = performance.now();
  const page = store.events({ runId: "bench-run-0", limit: 5000 });
  const timelineMs = performance.now() - t;
  t = performance.now();
  let exported = 0;
  for (const event of store.iterate()) exported += JSON.stringify(event).length + 1;
  const exportMs = performance.now() - t;
  store.close();
  const dbBytes = statSync(dbPath).size;
  rmSync(home, { recursive: true, force: true });
  if (!verified.ok) throw new Error("chain broken");
  return {
    captureLevel: level,
    events: count,
    appendPerSec: Math.round(count / (appendMs / 1000)),
    pipelineUsPerEvent: r1((pipelineMs * 1000) / n),
    rawPayloadBytesPerEvent: Math.round(rawBytes / n),
    storedBytesPerEvent: Math.round(dbBytes / count),
    dbMiB: r1(dbBytes / 1048576),
    verifyMs: Math.round(verifyMs),
    rebuildMs: Math.round(rebuildMs),
    boardQueryMs: r1(boardMs),
    timelineQueryMs: r1(timelineMs),
    timelineEvents: page.length,
    exportMs: Math.round(exportMs),
    exportMiB: r1(exported / 1048576),
  };
}

const results = [];
for (const level of ["minimal", "metadata", "full"] as const) {
  results.push(await scenario(level, total));
}
const perHour = profile.events.length / profile.durationHours;
const report = {
  date: new Date().toISOString(),
  node: process.version,
  platform: `${platform()} ${arch()}`,
  cpu: cpus()[0]?.model ?? "unknown",
  cpus: cpus().length,
  profile: {
    events: profile.events.length,
    hours: profile.durationHours,
    eventsPerHour: Math.round(perHour),
  },
  results,
};
console.table(results);
console.log(`Real session rate: ${Math.round(perHour)} hook events/hour`);
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify(report, null, 2)}\n`);
