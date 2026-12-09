---
"@craftorio/engine": minor
---

Engine modules get a contract (#178): the JSDoc types of `domains/<module>/index.js`, hashed per module in `packages/contract/module-contracts.json` by `npm run contract` and checked by `npm run check`, with a `contract.test.js` per module (workspace, platform, providers, project, run first). A `scope: module` suite runs only the consumers' contract tests when a changed module's hash is the same as on the base and the consumer uses only its entry; otherwise their whole tests, as before.
