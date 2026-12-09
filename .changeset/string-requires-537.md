---
"@craftorio/engine": patch
---

Affected-test selection counts real imports only (#537): a `require('…')` or `import … from '…'` written inside a string or template literal, as test fixtures do, no longer selects test files the change cannot break.
