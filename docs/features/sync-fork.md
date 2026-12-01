---
order: 171
---

<!-- section:workflows -->
## Sync fork (`workflows/sync-fork.yaml`)

Code & Build (#197). Brings the original's work into a fork (Fork + PR: `origin` is your fork,
`upstream` the original); **Sync with the original** on the Projects screen and the project page starts
it. The run starts from the local base branch, with the fork's own commits: develop (the developer
fetches `upstream/<base>` and merges it, resolving each conflict file by file and listing its decision;
one it cannot resolve stops at the Conflicts left gate) → suite (the build and the whole suite, failures
checked on the base) → your approval (commits brought in, release tags crossed, conflicts, tests).
`mode: local` merges into the local base and pushes it to your fork; `mode: remote` opens a pull request
on your fork. The merge commit is never rebased (`keep_merges`), and nothing is ever pushed to the original.
