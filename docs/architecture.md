# Architecture

This is a living summary. The full design is in
[PROJECT_BRIEF.md](PROJECT_BRIEF.md) §5 and the decisions in [adr/](adr/).

```mermaid
flowchart LR
  subgraph Agents
    CC[Claude Code]
    CX[Codex]
  end
  subgraph HAT
    HK["hat hook (short-lived process)"]
    SP[("spool/*.jsonl")]
    SV["Local server 127.0.0.1"]
    DB[("SQLite: event log + projections")]
    WEB["Web dashboard"]
  end
  CC -- "hook: JSON" --> HK
  CX -- "hook: JSON" --> HK
  HK -- "POST /api/ingest" --> SV
  OT["Agent OpenTelemetry (optional)"] -- "POST /v1/logs, /v1/traces" --> SV
  IM["hat import"] -- "POST /api/ingest (mode: import)" --> SV
  CC -. "session files" .-> IM
  CX -. "session files" .-> IM
  HK -. "server unreachable" .-> SP
  SP -. "ingested on startup" .-> SV
  SV --> DB
  SV -- "REST + SSE" --> WEB
```

## Flow

1. The agent fires an async command hook (ADR 0015), which runs HAT's hook
   bundle with the event JSON on stdin. The agent does not wait for it.
2. The hook stamps `occurredAt`, normalizes the payload with the agent's adapter, redacts secrets and posts
   it to the server with a short timeout (~300 ms).
3. If the server does not answer, the event is appended to `~/.hat/spool/` and
   the hook still exits 0.
4. The server is the **only writer** to SQLite (`node:sqlite`, ADR 0011). It
   assigns `seq`, appends the event to the hash-chained log (RFC 8785 JCS,
   ADR 0014), updates projections and notifies the dashboard over SSE.
5. On startup the server ingests any pending spool in order.
6. `hat import` reads the agents' own session files (Claude Code transcripts,
   Codex rollouts), turns them into the same drafts with `capture:
   "transcript"` and deterministic IDs, and posts them with `mode: "import"`.
   The server skips imported events for runs that hooks captured (ADR 0028).

Every event carries its capture channel (`hook`, `transcript`, `otel`, `user`,
`hat`), so metrics can always tell observed facts from reconstructed ones.

## Packages

| Package | Responsibility |
|---|---|
| `@hat/core` | Event schema (Zod 4), enums, API contract, JCS, hash chain (`/chain`), redaction, capture levels, upcasters, board rules, safe file editing (`/files`), install contract (`/install`), pure-JS SHA-256 |
| `@hat/store` | `node:sqlite`, migrations, append-only log with triggers, idempotent append, verify, projections, rebuild, metrics, recurring failures, harness blobs |
| `@hat/adapter-claude-code` | Claude Code normalization (real fixtures), transcript importer, settings and local-plugin installers |
| `@hat/adapter-codex` | Codex normalization (validated against the official schemas), rollout importer, `hooks.json` installer |
| `@hat/capture` | Hook runtime: project and Git detection without spawning `git`, harness snapshot, delivery with spool fallback |
| `@hat/server` | Fastify API, SSE, token and Host/Origin checks, spool drain, OTLP/HTTP JSON receiver, static dashboard |
| `@hat/web` | React dashboard |
| `@hat/i18n` | en/es catalogs shared by CLI and dashboard |
| `@hat-tool/cli` | `hat` binary (`dist/bin.js`), hook bundle (`dist/hook.cjs`, 17 KB) and dashboard (`dist/web`) |
| `@hat/mcp` | Placeholder until v0.3 |

## Adapter contract

Adding an agent must only require a new adapter package and its fixtures
(brief §18):

```ts
interface AgentAdapter {
  id: "claude-code" | "codex" | string;
  displayName: string;
  detect(): Promise<{ installed: boolean; version?: string }>;
  hookEvents(): readonly string[];
  install(opts: InstallOptions): Promise<InstallPlan>;
  uninstall(opts: InstallOptions): Promise<InstallPlan>;
  normalize(nativeEvent: string, payload: unknown, ctx: CaptureContext): HatEventDraft[];
  harnessFiles(): readonly string[];
}
```

## Local data

```
~/.hat/            # overridable with HAT_HOME
├── hat.db         # SQLite
├── config.json
├── token          # random local token, 0600
├── server.json    # running server port and PID
├── spool/         # pending events (*.jsonl)
└── logs/          # HAT's own structured logs, rotated
```
