---
status: "superseded by ADR-0030"
date: 2026-09-24
---

# Accessibility scope: automated checks yes, manual screen-reader review no

## Context and Problem Statement

Brief §14 set WCAG 2.2 AA as a requirement and asked for a manual review with
a screen reader (VoiceOver, NVDA) before every release. The maintainer has
clarified that the intent behind "accessibility" in the brief was good UX and
UI, and asked to drop the screen-reader review from the project. This ADR
changes the brief, so it records the decision.

## Considered Options

1. Keep the full requirement, including the manual screen-reader review.
2. Drop every accessibility measure.
3. Drop the manual screen-reader review; keep the automated checks and the
   practices that are also good UX.

## Decision Outcome

Chosen option: **3**, because the manual review is the only part with a
recurring human cost, while the rest costs nothing to keep and improves the
product for everyone.

- **Removed:** the manual screen-reader review and its script
  (`docs/a11y/`), and test T12 of the manual test guide. Release criteria no
  longer include it.
- **Kept:** axe checks in CI on every view, full keyboard use (including
  moving cards without dragging), visible focus, contrast in both themes,
  status shown with colour plus icon and text, reduced motion, English and
  Spanish, and `--plain` in the CLI. These double as UX quality checks
  (clear states, keyboard speed, legibility), and removing them would take
  work without saving any.
- The README no longer advertises a WCAG level; the brief's §14 goal is
  superseded by this ADR where they differ.

### Consequences

* Good, because no manual step blocks a release.
* Good, because the automated checks keep catching regressions for free.
* Bad, because problems that only a screen reader reveals may go unnoticed.
  If users who rely on one report issues, revisit this ADR.

## More Information

- Brief §14; ADR 0009 (React Aria Components), ADR 0020 (frontend
  baseline), ADR 0025 (guided CLI).
