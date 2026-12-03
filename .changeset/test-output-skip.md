---
"@craftorio/engine": patch
---

The visual-baseline check and the test lookups skip a project's `.test-output` folder (the tests' scratch), which a copy of the repository being written there could make fail.
