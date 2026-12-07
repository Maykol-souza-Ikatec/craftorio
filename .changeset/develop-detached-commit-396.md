---
"@craftorio/engine": patch
---

A developer that commits its work on the run's detached worktree now passes the develop step on its first turn (#396): the run's branch is created at its commit, instead of failing the step and spending a second developer turn.
