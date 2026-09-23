---
status: accepted
date: 2026-09-23
---

# HAT v0.1 is a passive observer

## Context and Problem Statement

There are tools that orchestrate agents and tools that trace model calls. The missing layer is connecting units of work with the harness. Orchestration and LLM analysis would widen scope and cost.

## Considered Options

* Passive observer (hooks only)
* Observer plus orchestration (launch agents, manage worktrees)
* Observer plus LLM-based analysis

## Decision Outcome

Chosen option: "Passive observer", because it delivers the core value (facts and deterministic metrics) with zero tokens and no interference with how people already run agents.

### Consequences

* Good, because v0.1 spends no tokens and sends no data off the machine.
* Good, because agents run exactly as before.
* Bad, because interpretation (self-reports, discrepancies) waits until v0.3.
