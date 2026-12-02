---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/front-build": minor
"@craftorio/shared": patch
---

The PRs screen's Preview shows a pull request's Files changed and Commits from the platform (#227): each file's status, +/- and diff with line numbers (a large file loads alone, channel `pulls:files`), a commit's own changes, the commits with their author, age and CI, a "Since my review" toggle, and "viewed" marks kept per PR and file (channel `pulls:viewed`).
