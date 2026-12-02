---
"@craftorio/engine": patch
---

The suite step's base check runs in affected (files) rounds too (#233): the failing test files run on the base from the step's whole command, so a failure red on the base stays pre-existing instead of going back to the test writer.
