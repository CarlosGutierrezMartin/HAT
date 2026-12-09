---
status: "accepted"
date: 2026-12-09
---

# Screen-reader support is tested: accessibility-tree checks in CI, a manual pass before releases

## Context and Problem Statement

ADR 0026 dropped the manual screen-reader review and kept only axe. Brief v2
§16 asks again for a screen-reader review before every release, and the
maintainer has confirmed it: ADR 0026 is not kept, and any tool that helps
(Playwright, a real screen reader) may be used. axe checks rules on the DOM;
it does not check what a screen reader actually walks through: one H1, a
sane heading outline, landmarks to jump between, and a name for every
control in the focus order.

## Considered Options

1. Keep ADR 0026 (axe only).
2. Drive real screen readers in CI (VoiceOver through macOS automation, NVDA
   on Windows).
3. Check the accessibility tree in CI with Playwright, which is what screen
   readers consume, and keep a short manual pass with VoiceOver and NVDA
   before each release.

## Decision Outcome

Chosen option: **3**. Driving real screen readers in CI needs privileged
system setup on the runners and is flaky; the accessibility tree catches the
same structural defects deterministically on all three OSes, and the manual
pass covers what only listening reveals (verbosity, announcement timing).

- `e2e/screen-reader.spec.ts` reads `ariaSnapshot()` of every view, in English
  and Spanish, and fails when a view lacks the banner, navigation or main
  landmark, has other than one H1, skips a heading level, or exposes a
  control or image without a name. It also checks that the skip link is the
  first focus stop and moves focus to the content, and that every focus stop
  on the board has a name.
- axe (`e2e/a11y.spec.ts`) and the keyboard tests stay.
- [docs/a11y/screen-reader-script.md](../a11y/screen-reader-script.md) is
  restored, and the manual pass (VoiceOver with Safari, NVDA with Firefox) is
  test T12 and a release criterion again.
- The WCAG 2.2 AA target from the brief applies again.

### Consequences

* Good, because screen-reader regressions fail CI like any other bug.
* Bad, because a manual pass returns to every release; it takes about 20
  minutes per platform.

## More Information

- Supersedes [ADR 0026](0026-accessibility-scope.md).
- Playwright ARIA snapshots: https://playwright.dev/docs/aria-snapshots
- Brief v2 §16; ADR 0009 (React Aria Components).
