---
"@craftorio/contract": minor
---

Every channel of `contract.json` carries its schema `hash` (#247), written by `npm run contract`; the contract's overall hash is unchanged. Each screen has a `contract.test.js` that fails when it calls a method the contract lacks, and page tests fail when a fake `window.api` answer is outside its channel's result schema; a changed channel hash selects the screens that call it.
