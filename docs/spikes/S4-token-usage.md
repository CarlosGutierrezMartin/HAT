# S4: Token usage data

- **Status:** Done. Proposal in [ADR 0017](../adr/0017-otlp-receiver-for-usage.md).
- **Date checked:** 2026-09-23
- **Question:** What token usage data do Claude Code and Codex expose, and
  where?

## Sources

- Anthropic, *Claude Code: Monitoring*: https://code.claude.com/docs/en/monitoring-usage
- Anthropic, *Claude Code: Hooks reference*: https://code.claude.com/docs/en/hooks
- Codex source at commit `ab021e9f`: `codex-rs/otel/` (README and
  `src/events/session_telemetry.rs`) and the hook input schemas.
- OpenTelemetry, *OTLP specification*:
  https://github.com/open-telemetry/opentelemetry-proto/blob/main/docs/specification.md

## Findings

### Hooks

No hook payload in either agent carries token counts or cost.

### Transcripts

Both agents pass a `transcript_path`, but neither documents the transcript
format as a stable interface. Parsing it would be fragile.

### Native OpenTelemetry export

**Claude Code** exports OpenTelemetry metrics and log events when
`CLAUDE_CODE_ENABLE_TELEMETRY=1` and an exporter is configured
(`OTEL_LOGS_EXPORTER=otlp`, `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`,
`OTEL_EXPORTER_OTLP_ENDPOINT`, optional `OTEL_EXPORTER_OTLP_HEADERS`).

- The `claude_code.api_request` event carries `input_tokens`,
  `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`, `model`,
  `duration_ms`, `cost_usd` (documented as **estimated**) and `session.id`,
  plus `prompt.id`, which also appears in hook payloads.
- Prompt text, tool details and response bodies are **off by default**.
- Standard attributes include identity data (`user.email`,
  `user.account_uuid`, `organization.id`). HAT must drop them on ingest.

**Codex** has an OpenTelemetry provider with OTLP/HTTP exporters that support
JSON and binary protobuf. It records token usage on spans with the
OpenTelemetry GenAI attributes (`gen_ai.usage.input_tokens`,
`gen_ai.usage.output_tokens`, `gen_ai.usage.cache_read.input_tokens`) plus
`codex.usage.reasoning_output_tokens`, and logs a `codex.turn_cost` event
with `usage.estimated_usd`. The exact user-facing `config.toml` keys still
need to be confirmed from the official configuration reference.

### OTLP/HTTP

Default paths `/v1/logs`, `/v1/metrics`, `/v1/traces`, default port 4318. The
JSON encoding requires `Content-Type: application/json`, and receivers must
ignore unknown fields.

## Decision for v0.1

- Tokens are **reported facts** when the agent exports them; cost is always
  labeled **"estimated by the agent"**, never shown as a HAT fact.
- Without telemetry configured, the UI shows "not available" (brief §14).
- Proposed mechanism: a local OTLP/HTTP **JSON** receiver in the HAT server
  (ADR 0017, `proposed`: it adds an ingest surface and needs approval).
