---
"@craftorio/engine": patch
---

A suite step's `scope: module` now selects by module: the module map (packages/engine/modules.json) is generated from the layer rule's `scripts/layers.js` and kept in sync by `npm run check`, instead of a file that never existed, so rounds no longer fall back to the import graph with "no module map" (#520).
