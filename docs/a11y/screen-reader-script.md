# Screen-reader review script

Brief v2 §16 and [ADR 0030](../adr/0030-screen-reader-testing.md) require a
manual screen-reader pass before every release. CI already checks the
accessibility tree (`e2e/screen-reader.spec.ts`) and axe rules; this pass
covers what only listening reveals. Run this script with **both**
combinations and record the results in the table at the end.

| Platform | Screen reader | Browser |
|---|---|---|
| Windows | NVDA (current stable) | Firefox |
| macOS | VoiceOver | Safari |

## Setup

```sh
pnpm build
export HAT_HOME="$(mktemp -d)"     # an empty home, for step 1
node packages/cli/dist/bin.js start --port 4790
# After step 1, in another terminal with the same HAT_HOME, add demo data:
node scripts/seed-demo.mjs http://127.0.0.1:4790 "$(cat "$HAT_HOME/token")"
```

## Steps

Each step lists what should happen. Record any difference.

1. **Onboarding (no data).** Open the dashboard. The page title and the H1
   are announced. The empty state explains the next steps (`hat init`, open
   the agent, run a task), and the command is readable as text.
2. **Skip link.** Press Tab once. "Skip to content" is announced; Enter moves
   focus to the main region.
3. **Navigation.** Tab through the primary navigation. Each link is announced
   with its name, and the current page is identified as current.
4. **Project home.** With demo data, open a project. The summary figures are
   read with their labels (not bare numbers), and status is conveyed in words,
   not only by colour.
5. **Board structure.** Open the board. Each column is announced with its name
   and card count. Moving between cards announces the title, agent, status and
   duration.
6. **Move a card without dragging.** On a card, open "Move to…", choose
   another column and confirm. Focus stays on the moved card (or a predictable
   place), and the live region announces "<title> moved to <column>" exactly
   once.
7. **Filters.** Change the agent filter. The filter group has a name, and the
   result is perceivable (updated card counts are announced or reachable).
8. **Run timeline.** Open a run. Turns are headings or groups with names.
   Expanding an event announces its expanded state; the raw JSON is reachable
   and read as a code block. Failures are identified in words.
9. **Live updates.** While on the board, trigger a new event (use the agent or
   re-run the seed script). The update is not announced repeatedly, and focus
   does not jump.
10. **Settings.** Switch the language to Spanish: the page is announced in
    Spanish (the `lang` attribute changes). Switch theme and density: controls
    announce their state.
11. **Zoom and reflow.** At 200% zoom and at 320 CSS px width, all content is
    reachable without horizontal scrolling (WCAG 2.2 SC 1.4.10).
12. **Recurring failures.** On the project overview, move to the "Recurring
    failures" region. Each item reads the tool, the masked message, the
    counts and, when present, "Still happening on the current harness" or
    "Not seen since the harness changed" as text, not only as colour.
13. **Reduced motion.** With the OS "reduce motion" setting on, nothing
    animates.

## Results

| Step | NVDA + Firefox | VoiceOver + Safari | Notes |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 | | | |
| 5 | | | |
| 6 | | | |
| 7 | | | |
| 8 | | | |
| 9 | | | |
| 10 | | | |
| 11 | | | |
| 12 | | | |
| 13 | | | |

Reviewer, date, HAT version, and screen-reader and browser versions:

Every failure becomes an issue labelled `a11y` and blocks the release until it
is fixed or explicitly accepted.

## References

- W3C, *Web Content Accessibility Guidelines (WCAG) 2.2*:
  https://www.w3.org/TR/WCAG22/ (SC 1.4.10 Reflow, 2.4.1 Bypass Blocks,
  2.5.7 Dragging Movements, 4.1.3 Status Messages).
