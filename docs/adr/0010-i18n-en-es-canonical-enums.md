---
status: accepted
date: 2026-09-23
---

# English and Spanish from day one; canonical English enums

## Context and Problem Statement

HAT's audience includes English and Spanish speakers. Retrofitting i18n is costly, and translated values in data would break comparisons across users.

## Considered Options

* i18n from the first component, catalogs in `@hat/i18n`, enums stored in canonical English
* English only for v0.1

## Decision Outcome

Chosen option: "i18n from day one", because the cost is lowest at the start.

* All user-visible text lives in `packages/i18n/src/locales/{en,es}.json`; a test enforces identical keys and no empty values.
* The dashboard uses i18next / react-i18next with these catalogs; the CLI uses a tiny lookup in `@hat/i18n` and detects the locale from `LC_ALL` / `LC_MESSAGES` / `LANG`.
* Enums are stored in English and translated only in the UI. Dates, numbers and durations are formatted with `Intl`.

### Consequences

* Good, because translations are free for enums and comparable across users.
* Bad, because every UI change touches two catalogs.
