---
"@craftorio/engine": patch
"@craftorio/shared": patch
---

A merged pull request now records its documents by itself (#341): a Remote or Fork + PR run keeps its PR/MR's merge commit (from the app's merge or the platform) as `merged_commit`, so sdlc-record starts after the merge as it does after a local merge; a PR closed without merging still starts nothing.
