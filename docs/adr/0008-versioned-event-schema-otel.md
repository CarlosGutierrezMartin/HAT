---
status: accepted
date: 2026-09-23
---

# Normalized, versioned event schema aligned with OpenTelemetry GenAI where possible

## Context and Problem Statement

Claude Code and Codex emit different hook payloads that change often. HAT needs one stable internal vocabulary and a path to future export.

## Considered Options

* Own normalized schema with `schemaVersion`, upcasters and names aligned with OpenTelemetry GenAI conventions when there is a direct equivalent
* Store native payloads only and normalize at read time

## Decision Outcome

Chosen option: "Own normalized, versioned schema", because metrics and projections need one vocabulary, and versioning plus upcasters lets the schema evolve without rewriting stored events. The redacted original payload may be kept in `raw` depending on the capture level.

### Consequences

* Good, because adding an agent only needs an adapter that maps to known event types.
* Good, because OpenTelemetry export later is a mapping, not a redesign.
* Bad, because the OpenTelemetry GenAI agent conventions are still in Development status and may change.

## More Information

* OpenTelemetry, *Semantic Conventions for GenAI agent and framework spans*: https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-agent-spans/
