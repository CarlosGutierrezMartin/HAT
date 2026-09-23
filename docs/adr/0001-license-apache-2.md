---
status: accepted
date: 2026-09-23
---

# Use the Apache License 2.0

## Context and Problem Statement

HAT is open source and meant to be used by individuals and, later, companies. The license must be permissive and give contributors and users legal certainty.

## Considered Options

* Apache License 2.0
* MIT
* A copyleft license (GPL/AGPL)

## Decision Outcome

Chosen option: "Apache License 2.0", because it is permissive and includes an explicit patent grant, which MIT lacks. Copyleft would discourage adoption inside companies.

### Consequences

* Good, because users and contributors get an explicit patent license.
* Good, because it is widely understood and accepted by companies.
* Bad, because dependencies must be license-compatible (checked on every addition).

## More Information

Official text: https://www.apache.org/licenses/LICENSE-2.0 (the `LICENSE` file is the verbatim text from https://www.apache.org/licenses/LICENSE-2.0.txt).
