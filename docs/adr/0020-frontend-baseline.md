---
status: accepted
date: 2026-09-23
---

# Frontend baseline for the dashboard

## Context and Problem Statement

The brief fixes React, Vite, Tailwind CSS, TanStack Query, i18next, Lucide and React Aria Components, but not routing or rendering optimizations. The dashboard needs deep links (a run's timeline), a working back button and live updates without layout shifts.

## Considered Options

* React 19 + React Compiler, Vite, Tailwind CSS v4 with CSS-variable tokens, TanStack Router + TanStack Query
* The same without a router (view state only)
* A meta-framework (server rendering)

## Decision Outcome

Chosen option: "React 19 + React Compiler, Tailwind v4, TanStack Router + Query", implemented in M4.

* **React Compiler 1.0** memoizes automatically, which keeps live SSE updates cheap without hand-written `useMemo`. It is verified with the Vite React plugin at M4; if it does not integrate cleanly it is dropped with no code changes.
* **Tailwind CSS v4** with design tokens as CSS custom properties (theme, density), matching the brief.
* **TanStack Router** for type-safe routes (`/projects/:id/board`, `/runs/:id`) and search params (filters) that are shareable and survive reloads; it pairs with TanStack Query for loaders.
* A static SPA served by the local server, no server rendering: the server is on localhost and the data is live.

### Consequences

* Good, because every view has a URL, which helps keyboard and screen-reader users and makes bug reports reproducible.
* Bad, because TanStack Router is one more dependency to learn for contributors.

## More Information

* React Compiler: npm package `babel-plugin-react-compiler` 1.0.0, source https://github.com/facebook/react
* ADR 0009 (React Aria Components)
