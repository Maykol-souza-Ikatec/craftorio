---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/ui-kit": patch
---

Page tests load only their modules (#242): `loadApp({ modules })` and `loadPage({ modules })` run the base layers and the named modules of `fronts/modules.json`, the test selection follows them (a design-kit change such as `toast.js` now selects the page tests, another screen's change does not), and the page's file lists are checked against the module map by `npm run check`.
