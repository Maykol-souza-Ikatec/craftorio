---
"@craftorio/engine": minor
"@craftorio/shared": patch
---

A Revert workflow undoes a merged change and proves it (#287): an agent finds the commits of the issue or run you name and reverts them with `git revert` (no history rewrite, conflicts go to a developer), then the whole suite and the regression that motivated the revert must pass before anything lands; the reverted issue is reopened with a link, and the pull request refers to it instead of closing it.
