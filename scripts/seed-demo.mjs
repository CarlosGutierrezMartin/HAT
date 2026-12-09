#!/usr/bin/env node
// Seeds a running HAT server with a realistic demo project through the public
// ingest API (used for screenshots, e2e tests and benchmarks).
//
// Usage: node scripts/seed-demo.mjs <server-url> <token> [--now <iso>]
const [url, token] = process.argv.slice(2);
const nowFlag = process.argv.indexOf("--now");
const now = nowFlag > 0 ? Date.parse(process.argv[nowFlag + 1]) : Date.now();
if (!url || !token) {
  console.error("Usage: node scripts/seed-demo.mjs <server-url> <token>");
  process.exit(2);
}

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
let lastTime = 0;
let counter = 0;
const ulid = (time) => {
  const t = Math.max(time, lastTime);
  counter = t === lastTime ? counter + 1 : 0;
  lastTime = t;
  let head = "";
  for (let i = 0, rest = t; i < 10; i++, rest = Math.floor(rest / 32))
    head = ALPHABET[rest % 32] + head;
  let tail = counter
    .toString(32)
    .toUpperCase()
    .padStart(16, "0")
    .replace(/[ILOU]/g, "X");
  tail = [...tail].map((c) => (ALPHABET.includes(c) ? c : "0")).join("");
  return head + tail;
};

const projectId = "p_demo0000000000";
const events = [];
const at = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString();
function ev(source, runId, minutesAgo, type, payload, extra = {}) {
  const occurredAt = at(minutesAgo);
  events.push({
    id: ulid(Date.parse(occurredAt)),
    schemaVersion: 1,
    occurredAt,
    source,
    projectId,
    runId,
    git: { branch: extra.branch ?? "main" },
    captureLevel: "metadata",
    type,
    payload,
  });
}

function run(source, runId, start, prompt, steps, end) {
  ev(source, runId, start, "session.started", {
    trigger: "startup",
    model: source === "codex" ? "gpt-5-codex" : "claude-sonnet-5",
    projectName: "acme-api",
  });
  ev(source, runId, start - 0.2, "prompt.submitted", { prompt, promptLength: prompt.length });
  let t = start - 0.5;
  for (const [tool, target, ok, ms] of steps) {
    ev(source, runId, t, "tool.started", { toolName: tool, input: { command: target } });
    t -= ms / 60_000;
    ev(
      source,
      runId,
      t,
      ok ? "tool.completed" : "tool.failed",
      ok
        ? { toolName: tool, durationMs: ms }
        : { toolName: tool, durationMs: ms, error: `Exit code 1\n${target}: failed` },
    );
    t -= 0.3;
  }
  if (end) ev(source, runId, t - 0.1, end.type, end.payload ?? {});
}

run(
  "claude-code",
  "run-login",
  180,
  "Fix the flaky login test in auth.spec.ts",
  [
    ["Read", "src/auth/session.ts", true, 120],
    ["Bash", "pnpm test auth", false, 8200],
    ["Edit", "src/auth/session.ts", true, 300],
    ["Bash", "pnpm test auth", true, 7900],
  ],
  { type: "turn.stopped", payload: { message: "The test is stable now." } },
);
run(
  "codex",
  "run-pagination",
  95,
  "Add cursor pagination to GET /orders",
  [
    ["shell", "rg -n 'orders' src/routes", true, 900],
    ["apply_patch", "src/routes/orders.ts", true, 400],
    ["shell", "npm test -- orders", true, 12400],
  ],
  { type: "turn.stopped" },
);
run(
  "claude-code",
  "run-migration",
  40,
  "Write the migration for the invoices table",
  [
    ["Bash", "pnpm db:diff", true, 2100],
    ["Bash", "pnpm test auth", false, 7600],
    ["Write", "migrations/0042_invoices.sql", true, 200],
  ],
  { type: "permission.requested", payload: { reason: "permission", toolName: "Bash" } },
);
run(
  "claude-code",
  "run-docs",
  6,
  "Update the README with the new env vars",
  [
    ["Read", "README.md", true, 90],
    ["Edit", "README.md", true, 250],
  ],
  null,
);
run(
  "codex",
  "run-deps",
  300,
  "Upgrade fastify to v5",
  [["shell", "npm install fastify@5", false, 30000]],
  {
    type: "turn.failed",
    payload: { errorType: "rate_limit", error: "429 Too Many Requests" },
  },
);

const post = async (path, body) => {
  const res = await fetch(new URL(path, url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-hat-token": token },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
};

const result = await post("/api/ingest", { events });
const created = await post("/api/tasks", { projectId, title: "Rotate the staging API keys" });
await fetch(new URL("/api/tasks/auto-run-login", url), {
  method: "PATCH",
  headers: { "content-type": "application/json", "x-hat-token": token },
  body: JSON.stringify({ action: "accept" }),
});
console.log(JSON.stringify({ ...result, backlogTask: created.id, projectId }));
