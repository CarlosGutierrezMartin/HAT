---
status: accepted
date: 2026-09-23
---

# Local security: loopback only, local token and Host/Origin validation

## Context and Problem Statement

A local HTTP server can be reached by any web page open in the browser (CSRF, DNS rebinding) and by other local processes.

## Considered Options

* Loopback bind + mandatory local token + `Host`/`Origin` validation, closed CORS
* Loopback bind only

## Decision Outcome

Chosen option: "Loopback + token + Host/Origin validation", because loopback alone does not stop browser-based attacks.

* Listen only on `127.0.0.1`, on a configurable port (next free port if busy, recorded in `server.json`).
* A random token in `~/.hat/token` (mode 0600 or the Windows equivalent) is required on every request. `hat start` passes it to the dashboard in the URL fragment, which the app keeps in memory and removes from the address bar.
* Requests with an unexpected `Host` or a foreign `Origin` are rejected; CORS is closed.

### Consequences

* Good, because other sites open in the browser cannot read or write HAT data.
* Bad, because every client (hooks, dashboard, CLI) must read the token.

## Implementation notes (2026-09-23)

* The dashboard keeps the token in memory and in `sessionStorage` (scoped to
  the tab, cleared when it closes) so that a reload does not force the user
  back to `hat start`. It is removed from the address bar immediately and sent
  only in the `x-hat-token` header; live updates use a `fetch` stream instead
  of `EventSource` so the token never goes in a URL.
* The server also answers with `x-content-type-options`, `referrer-policy`,
  `x-frame-options: DENY` and a strict Content-Security-Policy for the page.
* A wrong `Host` returns 421, a foreign `Origin` 403, a missing or wrong token
  401 (constant-time comparison). Covered by `packages/server/src/server.test.ts`.
