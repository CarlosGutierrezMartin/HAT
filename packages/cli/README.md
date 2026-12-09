# @hat-tool/cli

HAT (Harness Engineering & Agentic Organization Tool) is a local, open-source
observer for coding agents and the system of record for your harness loop. It
captures Claude Code and Codex hook events, imports their past sessions,
stores everything in an append-only, hash-chained SQLite log on your machine,
and shows a kanban board, run timelines and recurring failures tied to the
harness that was loaded, at `127.0.0.1`, in English and Spanish. It never
calls a model and never sends data off your machine.

```sh
npm install -g @hat-tool/cli   # Node.js 22.13 or later
hat init                       # install hooks for Claude Code and/or Codex
hat import                     # load the last 30 days of sessions
hat start --background         # start the local dashboard
hat doctor                     # check that everything works
```

Other commands: `hat status`, `hat stop`, `hat service install` (start at
login), `hat verify`, `hat export`, `hat uninstall`.

Every export can be checked without HAT:
`node "$(npm root -g)/@hat-tool/cli/dist/verify-export.mjs" events.jsonl`.

Documentation, design decisions and source:
https://github.com/CarlosGutierrezMartin/HAT
(user guide in [English](https://github.com/CarlosGutierrezMartin/HAT/blob/main/docs/user-guide.md)
and [Spanish](https://github.com/CarlosGutierrezMartin/HAT/blob/main/docs/user-guide.es.md)).

License: Apache-2.0.
