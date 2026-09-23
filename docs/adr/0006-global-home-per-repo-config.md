---
status: accepted
date: 2026-09-23
---

# Global storage in ~/.hat with optional per-repository config

## Context and Problem Statement

HAT observes several repositories and agents on one machine. Data must be private and in one place; per-project settings should be shareable through version control.

## Considered Options

* Global `~/.hat` (overridable with `HAT_HOME`) plus optional versioned `hat.config.json` per repository
* A `.hat/` data folder inside each repository

## Decision Outcome

Chosen option: "Global `~/.hat` plus optional `hat.config.json`", because captured data never ends up inside a repository by accident, while project name, harness files and capture level can still be versioned per repository.

### Consequences

* Good, because one database gives cross-project views.
* Good, because `HAT_HOME` makes tests and development isolated.
* Bad, because moving a repository changes its project ID when it has no Git remote.
