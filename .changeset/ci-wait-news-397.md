---
"@craftorio/engine": patch
"@craftorio/shared": patch
---

The CI step no longer hands a GitHub failure to the developer while other checks are still running, calls an agent again only when the pull request changes, and re-runs a job that failed for a runner error once by itself before asking anyone (#397).
