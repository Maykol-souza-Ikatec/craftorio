---
"@craftorio/engine": patch
---

The protected-files and test-files guards no longer refuse what a rebase onto the base brought (a clean three-way merge of the branch's and the base's versions, also inside a rebase stopped on a branch commit), so resolve_merge goes on after a clean rebase; an edit on top is still refused (#445).
