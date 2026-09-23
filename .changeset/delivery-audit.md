---
"@hat-tool/cli": patch
---

`hat doctor` now looks for signs of lost events: recent hook errors, spool files that could not be ingested, tool calls without a result and runs without a start. Resumed sessions no longer keep the end time of their previous exit; run `hat rebuild` once to fix runs recorded before this change.
