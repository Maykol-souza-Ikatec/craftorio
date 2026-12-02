---
"@craftorio/engine": minor
---

A `type: check` step takes `guards: <guard list>` (#235): after the check command, each test file of the list runs with `node --test`, the run's test workers at a time, and a failing guard fails the step as a rule finding naming it. The AI Development workflows' `rule_check` runs `test/guards.json`, so a broken repository guard goes back to develop before the review instead of after the whole suite.
