---
"@hat-tool/cli": patch
---

`hat doctor` now fails when the Node.js binary the hooks call exists but no longer starts (for example after a Homebrew upgrade), instead of reporting the hooks as installed while nothing is captured.
