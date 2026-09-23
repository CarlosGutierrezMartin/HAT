---
status: accepted
date: 2026-09-23
---

# Zod 4 schemas as the single contract, with generated JSON Schema

## Context and Problem Statement

The brief puts input and output schemas in `core` and reuses them in the client. External tools (verifiers, future exporters, other-language consumers) cannot read Zod.

## Considered Options

* Zod 4 as the source of truth, JSON Schema generated from it
* JSON Schema as the source, types generated
* TypeScript types only

## Decision Outcome

Chosen option: "Zod 4 as the source of truth".

* `@hat/core` defines the event envelope and every payload as Zod 4 schemas, with a discriminated union on `type`.
* The JSON Schema for events is generated with Zod 4's built-in `z.toJSONSchema()` and checked into `docs/`, with a test that fails when it is stale (this is the "generated or synchronized" `event-schema.md` of the brief).
* The server validates requests and responses with the same schemas through `fastify-type-provider-zod`; the dashboard imports them for typed API calls.

### Consequences

* Good, because one definition drives runtime validation, types, docs and external verification.
* Bad, because contributors must regenerate the JSON Schema when a schema changes (enforced by the test).

## More Information

* Zod: https://zod.dev (homepage declared in the npm package). `z.toJSONSchema` verified in the typings of `zod` 4.6.5.
* `fastify-type-provider-zod` 7 declares peer dependencies on `fastify` ^5.5, `zod` >=4.1.5 and `@fastify/swagger`; re-check at M3.
