---
"@craftorio/engine": minor
"@craftorio/shared": minor
---

A new `test` workflow (#283) writes tests only for a `test` issue: `edits_code: false` sends back a turn that changes production code, the new tests must pass on the current code, and a suite step's `runs: 3` runs them three times, alone, before the merge (a file that passes in one run and fails in another is flaky and goes back to the test writer). New E2E scenarios run three times with their own `e2e_command`.
