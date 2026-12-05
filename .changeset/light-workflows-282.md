---
"@craftorio/engine": minor
"@craftorio/shared": patch
---

Light chore and style workflows (#282): `chore` runs develop, the rule checks, the suite and the merge with Sonnet agents, and reviews only when the change touches production code; `style` runs the project's formatter with no agent, then a new `format_check` step proves the diff is formatting only (a change of logic stops the run as a refactor) before the quick suite and the merge.
