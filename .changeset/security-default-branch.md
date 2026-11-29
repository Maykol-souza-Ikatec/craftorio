---
"@craftorio/front-analyser": patch
"@craftorio/engine": patch
"@craftorio/contract": patch
---

The Security tab reads the merged code (#169). Run, Run all and Update the stale ones bring the project's default
branch up to its remote first; when it cannot be fast-forwarded (uncommitted changes, another branch, diverged) the tab
says why and names the commit the tools read. A tool is stale when its commit is behind the remote too ("N commits on
the remote since then"). A Security run that ends with its PR merged runs that finding's tools again, and the app
fast-forwards the default branch whenever it reads a run's PR merged. `security:run` answers the update with the same
shape as `architecture:analyze` (`DEFAULT_BRANCH_UPDATE`).
