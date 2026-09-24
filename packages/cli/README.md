# @hat-tool/cli

HAT (Harness Engineering & Agentic Organization Tool) is a local, open-source
observer for coding agents. It captures Claude Code and Codex hook events,
stores them in an append-only, hash-chained SQLite log on your machine, and
shows them as a kanban board and run timeline at `127.0.0.1`, in English and
Spanish. It never calls a model and never sends data off your machine.

```sh
npm install -g @hat-tool/cli   # Node.js 22.13 or later
hat init                       # install hooks for Claude Code and/or Codex
hat start --background         # start the local dashboard
hat doctor                     # check that everything works
```

Other commands: `hat status`, `hat stop`, `hat service install` (start at
login), `hat verify`, `hat export`, `hat uninstall`.

Every export can be checked without HAT:
`node "$(npm root -g)/@hat-tool/cli/dist/verify-export.mjs" events.jsonl`.

Documentation, design decisions and source:
https://github.com/CarlosGutierrezMartin/HarnessAsana
(user guide in [English](https://github.com/CarlosGutierrezMartin/HarnessAsana/blob/main/docs/user-guide.md)
and [Spanish](https://github.com/CarlosGutierrezMartin/HarnessAsana/blob/main/docs/user-guide.es.md)).

License: Apache-2.0.
