---
"@craftorio/engine": minor
"@craftorio/shared": minor
---

Clean history before a run lands (#425): a new Clean the history step, run by the merge agent, squashes the run's own commits (the engine's `WIP: uncommitted work` commit and any "wip" commit) into clean conventional commits, with the tree checked byte-identical, before the local merge or before the PR/MR is opened or updated; a branch that still has a WIP commit is refused and goes back to that step. `merge_method` in `.craftorio/project.yaml` sets the PR's merge method (auto-merge follows it).
