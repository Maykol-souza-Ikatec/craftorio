---
"@craftorio/contract": minor
"@craftorio/engine": minor
---

Every channel of `contract.json` carries its schema `hash` (#247), written by `npm run contract`; the contract's overall hash is unchanged. Each screen has a `contract.test.js` that fails when it calls a method the contract lacks, and page tests fail when a fake `window.api` answer is outside its channel's result schema; the suite's affected and module scopes run the tests of the screens calling a channel whose hash changed, is new or is gone, and a screen's contract test when its files change.
