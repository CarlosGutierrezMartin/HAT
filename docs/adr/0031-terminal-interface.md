# ADR 0031: Terminal-style interface with an ASCII hard hat

- Status: Accepted
- Date: 2026-12-09

## Context

Carlos asked for an ASCII style for the hard hat and for the interface. Four
mockups were compared (terminal, blueprint, construction site, printed manual)
and he chose the terminal style.

## Decision

- One monospace face (JetBrains Mono) for the whole dashboard; Atkinson
  Hyperlegible and Barlow Condensed are no longer loaded.
- ASCII glyphs replace icons (`components/Glyph.tsx`): column states read as a
  checklist (`[ ]`, `[>]`, `[!]`, `[?]`, `[✓]`, `[-]`), disclosures as `[+]`/`[-]`.
  Glyphs are always `aria-hidden` and paired with text.
- Section headings are box edges (`┌─ Title ───`), with empty alt text on the
  corner so screen readers hear only the title.
- Square corners, no shadows. Dark is the native look; the light theme is the
  same terminal on paper. Amber marks what needs the human; other colours are
  states only. All pairs keep WCAG AA contrast.
- The logo is the hard hat drawn in ASCII (`components/Logo.tsx`).

## Consequences

Lucide is no longer used by the dashboard. axe, the screen-reader structure
checks and the keyboard e2e tests still apply unchanged.
