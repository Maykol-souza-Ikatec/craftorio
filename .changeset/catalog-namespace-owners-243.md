---
"@craftorio/engine": minor
---

A change to the interface catalogs selects tests by the changed keys (#243): each key namespace has an owner in `fronts/modules.json`, so editing a `backlog.` key runs the backlog screen's tests, their slow tests and the catalog guards instead of every test that reads `en.json`, and a key in a namespace nobody owns fails the catalog check.
