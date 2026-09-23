# Research spikes (v0.1)

Spikes run before M1 (brief §17). Each one ends with a written result here and,
where it decides something, an ADR.

| ID | Question | Status |
|---|---|---|
| [S1](S1-hooks.md) | Which hooks do Claude Code and Codex expose today, with which payloads and config files? | Done; real fixtures pending |
| [S2](S2-sqlite-driver.md) | `node:sqlite` or `better-sqlite3`? | Done: `node:sqlite` (ADR 0011) |
| [S3](S3-codex-goal.md) | How to detect the state of a Codex `/goal`? | Partial: not exposed by hooks; manual goals in v0.1 |
| [S4](S4-token-usage.md) | What token usage data do both agents expose, and where? | Done: native OpenTelemetry (ADR 0017, proposed) |

Rules: cite only official documentation or primary sources, record the date
and agent versions checked, and store real payloads (anonymized) in
`fixtures/`.
