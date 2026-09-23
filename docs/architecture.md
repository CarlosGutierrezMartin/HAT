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

## Packages

| Package | Responsibility | Status |
|---|---|---|
| `@hat/core` | Event schema (Zod), domain types, enums, schema version, JCS, hash chain (`@hat/core/chain`), redaction, capture levels, upcasters, board rules | M1 done |
| `@hat/store` | `node:sqlite`, migrations, append-only log (triggers), idempotent append, verify, projections, rebuild | M1 done |
| `@hat/adapter-claude-code` | Claude Code payloads → HAT events; hook install/uninstall | M0 stub |
| `@hat/adapter-codex` | Codex payloads → HAT events; hook install/uninstall | M0 stub |
| `@hat/server` | HTTP API, ingest, SSE, dashboard serving, local auth | M0 stub |
| `@hat-tool/cli` | `hat` binary; bundles everything above (only published package) | `--help`, `--version`, `verify`, internal `rebuild` |
| `@hat/web` | React dashboard | M0 stub |
| `@hat/i18n` | en/es catalogs shared by CLI and web | M0: catalogs + parity test |
| `@hat/mcp` | MCP self-report server | Placeholder until v0.3 |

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
