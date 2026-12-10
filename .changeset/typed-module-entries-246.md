---
"@craftorio/contract": patch
"@craftorio/ui-kit": patch
---

Each front module offers its public globals from one typed entry (#246): the base modules and five screens have a `// @ts-check` entry with JSDoc on every offered global, `page-globals.js` types them from the entries, `fronts/modules.json` records the offered globals and their hash, and `npm run check` fails when a module reads a global the defining module's entry does not offer.
