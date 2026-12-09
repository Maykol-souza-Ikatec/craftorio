---
"@craftorio/engine": patch
---

On Windows the rebase folder of a run's worktree keeps git's own spelling of its path (#501): a rebase in progress is named by the same path git reports, so resolve_merge's checks agree on Windows as on Linux.
