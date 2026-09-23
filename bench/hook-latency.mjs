#!/usr/bin/env node
// Hook latency benchmark (brief §11: p95 < 150 ms end to end).
//
// Spawns the real hook bundle once per sample, feeding a real captured payload
// on stdin, exactly as an agent would. Scenarios:
//   node-baseline  `node -e ""`: the floor any Node hook pays
//   spool          no server running: normalize, redact, write the spool file
//   server         a local HTTP server answers 200: normalize, redact, POST
//   session-start  SessionStart with the harness snapshot of this repository
//
// Usage: node bench/hook-latency.mjs [samples=60] [--json out.json] [--max-p95 ms]
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { arch, cpus, platform, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const hook = join(root, "packages", "cli", "dist", "hook.cjs");
const args = process.argv.slice(2);
const samples = Number(args.find((a) => /^\d+$/.test(a)) ?? 60);
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined;
const maxP95 = args.includes("--max-p95") ? Number(args[args.indexOf("--max-p95") + 1]) : undefined;

const fixture = (name) => {
  const data = JSON.parse(
    readFileSync(join(root, "fixtures", "claude-code", `${name}.json`), "utf8"),
  );
  data.cwd = root;
  return JSON.stringify(data);
};

function run(argv, stdin, env) {
  return new Promise((resolve, reject) => {
    const start = process.hrtime.bigint();
    const child = spawn(process.execPath, argv, {
      env: { ...process.env, ...env },
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      code === 0 ? resolve(ms) : reject(new Error(`exit ${code}`));
    });
    child.stdin.end(stdin);
  });
}

const pct = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
function stats(values) {
  const s = [...values].sort((a, b) => a - b);
  const r = (x) => Math.round(x * 10) / 10;
  return {
    n: s.length,
    p50: r(pct(s, 50)),
    p95: r(pct(s, 95)),
    max: r(s[s.length - 1]),
    mean: r(s.reduce((a, b) => a + b, 0) / s.length),
  };
}

async function scenario(name, argv, stdin, env) {
  await run(argv, stdin, env); // warm the OS file cache
  const values = [];
  for (let i = 0; i < samples; i++) values.push(await run(argv, stdin, env));
  return { name, ...stats(values) };
}

const home = mkdtempSync(join(tmpdir(), "hat-bench-"));
const results = [];
try {
  results.push(await scenario("node-baseline", ["-e", ""], "", {}));
  results.push(
    await scenario("spool", [hook, "claude-code", "PostToolUse"], fixture("PostToolUse"), {
      HAT_HOME: home,
    }),
  );

  let received = 0;
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      received++;
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  writeFileSync(
    join(home, "server.json"),
    JSON.stringify({ port: server.address().port, pid: process.pid, startedAt: "" }),
  );
  writeFileSync(join(home, "token"), "bench");
  results.push(
    await scenario("server", [hook, "claude-code", "PostToolUse"], fixture("PostToolUse"), {
      HAT_HOME: home,
    }),
  );
  results.push(
    await scenario(
      "session-start",
      [hook, "claude-code", "SessionStart"],
      fixture("SessionStart"),
      { HAT_HOME: home },
    ),
  );
  server.close();
  if (received < samples * 2)
    throw new Error(`server received ${received} batches, expected ${samples * 2}`);
} finally {
  rmSync(home, { recursive: true, force: true });
}

const report = {
  date: new Date().toISOString(),
  node: process.version,
  platform: `${platform()} ${arch()}`,
  cpu: cpus()[0]?.model ?? "unknown",
  cpus: cpus().length,
  samples,
  results,
};
console.table(results);
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify(report, null, 2)}\n`);
if (maxP95 !== undefined) {
  const worst = results
    .filter((r) => r.name !== "node-baseline")
    .reduce((a, b) => (b.p95 > a.p95 ? b : a));
  if (worst.p95 > maxP95) {
    console.error(`p95 ${worst.p95} ms (${worst.name}) exceeds ${maxP95} ms`);
    process.exit(1);
  }
}
