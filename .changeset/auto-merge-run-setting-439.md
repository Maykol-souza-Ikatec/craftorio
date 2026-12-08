---
"@craftorio/engine": patch
"@craftorio/shared": patch
"@craftorio/front-build": patch
---

Auto-merge really merges (#439): a run started with the project's Merge automático on (feature, fix, refactor…) now merges its green PR itself, whatever inputs its workflow declares, and keeps the setting when resumed or recovered; the PRs screen says "merging" only while a live run with auto-merge on waits on the PR, otherwise the real state (waiting for checks, refused, off for this run, no run merging it).
