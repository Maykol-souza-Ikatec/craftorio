---
"@craftorio/engine": patch
---

A Feature run that changes code every screen loads (the `everyScreen` list of `e2e-suites.json`, such as `packages/shared/`) now runs its E2E step with every suite, even when the issue has no scenario of its own, instead of running no E2E at all (#522).
