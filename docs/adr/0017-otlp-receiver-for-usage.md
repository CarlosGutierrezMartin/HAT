---
status: accepted
date: 2026-09-23
---

# Receive token usage through a local OTLP/HTTP JSON endpoint

## Context and Problem Statement

Brief §16 wants tokens and cost only when the agent exposes them. Spike S4 found that no hook payload carries usage and that transcripts are not a documented format, but both agents export usage through OpenTelemetry: Claude Code's `claude_code.api_request` log event, and Codex spans with OpenTelemetry GenAI `gen_ai.usage.*` attributes.

## Considered Options

* Local OTLP/HTTP JSON receiver in the HAT server
* Parse agent transcripts
* Show "not available" only

## Decision Outcome

Chosen option: "Local OTLP/HTTP JSON receiver".

* The server accepts `POST /v1/logs` and `/v1/traces` with `Content-Type: application/json` on 127.0.0.1, authenticated with the local token sent through `OTEL_EXPORTER_OTLP_HEADERS`. Binary protobuf is not accepted in v0.1, so no protobuf dependency is needed.
* Only allow-listed usage attributes are kept (tokens, model, duration, session and prompt ids, agent-estimated cost). Identity attributes (`user.email`, account and organization ids) and any content are dropped before persisting.
* Each record becomes a new event type `usage.reported` (source = the agent), linked to its run through `session.id` / `prompt.id`. Cost is stored and shown as **estimated by the agent**.
* `hat init` offers, opt-in, to set the telemetry environment for each agent. If the user declines, the UI shows "not available".


### Consequences

* Good, because token data comes from a documented interface instead of undocumented transcripts.
* Good, because it aligns HAT with OpenTelemetry GenAI semantics, easing a future export.
* Bad, because users who already send telemetry to another backend must add HAT as a second exporter or use a collector.
* Bad, because it is another endpoint to secure (same token and Host/Origin rules as ADR 0007).

## More Information

* Spike: [S4](../spikes/S4-token-usage.md)
* Anthropic, *Monitoring*: https://code.claude.com/docs/en/monitoring-usage
* OpenTelemetry, *OTLP specification*: https://github.com/open-telemetry/opentelemetry-proto/blob/main/docs/specification.md

## Validation (2026-09-23)

Approved by the maintainer. A real Claude Code 2.1.281 session exporting
`http/json` to a local sink produced `POST /v1/logs` and `POST /v1/metrics`
requests; the `api_request` record carried `input_tokens`, `output_tokens`,
`cache_read_tokens`, `cache_creation_tokens`, `cost_usd`, `duration_ms`,
`model` and `session.id`, plus identity attributes that HAT drops. The
anonymized request is in `fixtures/claude-code/otlp-logs-api-request.json`.
Integer attributes arrived as JSON numbers even though OTLP/JSON allows
strings for 64-bit integers, so the receiver accepts both.
