---
"@craftorio/engine": minor
---

A run's suite selects the front's tests by module (#244): a changed screen or kit file runs its module's tests (page tests included) and the `contract.test.js` of the modules using it directly, or their whole tests when its public globals changed, instead of every page test the page harness reaches.
