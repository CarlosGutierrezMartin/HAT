#!/usr/bin/env node
// End-to-end server benchmark against the built CLI (`pnpm build` first).
//
// - ingest latency as a hook sees it (one event per POST, sequential)
// - ingest throughput with 8 concurrent clients
// - SSE delivery delay (POST accepted -> event received on /api/stream)
// - server resident memory after the load (Linux only, from /proc)
// - dashboard: bundle size, and board load time in Chromium with 300 tasks
//   (only when HAT_E2E_CHROMIUM or a Playwright browser is available)
//
// Usage: node bench/server.mjs [events=5000] [--json out.json]
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { arch, cpus, platform, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const total = Number(args.find((a) => /^\d+$/.test(a)) ?? 5000);
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined;
const cli = join(root, "packages", "cli", "dist", "bin.js");
if (!existsSync(cli)) throw new Error("Build first: pnpm build");

const home = mkdtempSync(join(tmpdir(), "hat-bench-server-"));
const server = spawn(process.execPath, [cli, "start", "--port", "0", "--no-open"], {
  env: { ...process.env, HAT_HOME: home },
  stdio: "ignore",
});
const serverFile = join(home, "server.json");
for (let i = 0; i < 200 && !existsSync(serverFile); i++)
  await new Promise((r) => setTimeout(r, 50));
const { port } = JSON.parse(readFileSync(serverFile, "utf8"));
const token = readFileSync(join(home, "token"), "utf8").trim();
const url = `http://127.0.0.1:${port}`;

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
let seq = 0;
const ulid = () => {
  let t = Date.now();
  let head = "";
  for (let i = 0; i < 10; i++, t = Math.floor(t / 32)) head = ALPHABET[t % 32] + head;
  let n = seq++;
  let tail = "";
  for (let i = 0; i < 16; i++, n = Math.floor(n / 32)) tail = ALPHABET[n % 32] + tail;
  return head + tail;
};
const payload = JSON.parse(
  readFileSync(join(root, "fixtures", "claude-code", "PostToolUse.json"), "utf8"),
);
const draft = (i) => ({
  id: ulid(),
  schemaVersion: 1,
  occurredAt: new Date().toISOString(),
  source: "claude-code",
  projectId: "p_bench",
  runId: `run-${Math.floor(i / 50)}`,
  captureLevel: "metadata",
  type: i % 50 === 0 ? "session.started" : i % 2 ? "tool.completed" : "tool.started",
  payload:
    i % 50 === 0
      ? { projectName: "bench" }
      : {
          toolName: "Bash",
          durationMs: 42,
          output: { stdout: payload.tool_response.stdout.slice(0, 280) },
        },
});
const post = async (body) => {
  const res = await fetch(`${url}/api/ingest`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hat-token": token },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(String(res.status));
  await res.arrayBuffer();
};
const pct = (s, p) => s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
const r1 = (x) => Math.round(x * 10) / 10;

// Warm up.
for (let i = 0; i < 50; i++) await post({ events: [draft(i)] });

const latencies = [];
const t0 = performance.now();
for (let i = 0; i < total; i++) {
  const s = performance.now();
  await post({ events: [draft(i)] });
  latencies.push(performance.now() - s);
}
const sequentialSec = (performance.now() - t0) / 1000;
latencies.sort((a, b) => a - b);

const t1 = performance.now();
let next = 0;
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (next < total) {
      const i = next++;
      await post({ events: [draft(i)] });
    }
  }),
);
const concurrentSec = (performance.now() - t1) / 1000;

// SSE delay.
const controller = new AbortController();
const stream = await fetch(`${url}/api/stream`, {
  headers: { "x-hat-token": token },
  signal: controller.signal,
});
const reader = stream.body.getReader();
const decoder = new TextDecoder();
const sseDelays = [];
for (let i = 0; i < 50; i++) {
  const s = performance.now();
  await post({ events: [draft(i)] });
  let buf = "";
  while (!buf.includes("\n\n") || !/^data: /m.test(buf))
    buf += decoder.decode((await reader.read()).value);
  sseDelays.push(performance.now() - s);
}
controller.abort();
sseDelays.sort((a, b) => a - b);

let rssMiB = null;
try {
  const status = readFileSync(`/proc/${server.pid}/status`, "utf8");
  rssMiB = r1(Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0) / 1024);
} catch {
  // Not Linux.
}

// Dashboard.
const assets = join(root, "packages", "cli", "dist", "web", "assets");
const size = (ext) =>
  readdirSync(assets)
    .filter((f) => f.endsWith(ext))
    .reduce((a, f) => a + statSync(join(assets, f)).size, 0);
const dashboard = {
  jsKiB: Math.round(size(".js") / 1024),
  cssKiB: Math.round(size(".css") / 1024),
  fontKiB: Math.round((size(".woff2") + size(".woff")) / 1024),
};
try {
  const { chromium } = await import("@playwright/test");
  const tasks = [];
  for (let i = 0; i < 300; i++)
    tasks.push(
      fetch(`${url}/api/tasks`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-hat-token": token },
        body: JSON.stringify({ projectId: "p_bench", title: `Task ${i}` }),
      }),
    );
  await Promise.all(tasks);
  const browser = await chromium.launch(
    process.env.HAT_E2E_CHROMIUM ? { executablePath: process.env.HAT_E2E_CHROMIUM } : {},
  );
  const loads = [];
  for (let i = 0; i < 5; i++) {
    const page = await browser.newPage();
    const s = performance.now();
    await page.goto(`${url}/projects/p_bench/board#token=${token}`);
    await page.getByTestId("card").first().waitFor();
    loads.push(performance.now() - s);
    dashboard.cards = await page.getByTestId("card").count();
    await page.close();
  }
  await browser.close();
  loads.sort((a, b) => a - b);
  dashboard.boardLoadMsP50 = r1(pct(loads, 50));
  dashboard.boardLoadMsMax = r1(loads.at(-1));
} catch (error) {
  dashboard.browser = `skipped: ${error.message.split("\n")[0]}`;
}

server.kill();
await new Promise((r) => setTimeout(r, 300));
const dbMiB = r1(statSync(join(home, "hat.db")).size / 1048576);
rmSync(home, { recursive: true, force: true });

const report = {
  date: new Date().toISOString(),
  node: process.version,
  platform: `${platform()} ${arch()}`,
  cpu: cpus()[0]?.model ?? "unknown",
  ingest: {
    events: total,
    sequentialP50Ms: r1(pct(latencies, 50)),
    sequentialP95Ms: r1(pct(latencies, 95)),
    sequentialPerSec: Math.round(total / sequentialSec),
    concurrent8PerSec: Math.round(total / concurrentSec),
    sseDelayP50Ms: r1(pct(sseDelays, 50)),
    sseDelayP95Ms: r1(pct(sseDelays, 95)),
    serverRssMiB: rssMiB,
    dbMiB,
  },
  dashboard,
};
console.log(JSON.stringify(report, null, 2));
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify(report, null, 2)}\n`);
