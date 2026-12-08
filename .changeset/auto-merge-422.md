---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/front-analyser": minor
"@craftorio/front-build": minor
---

Auto-merge per project (#422): turn it on in Project Settings (or `auto_merge` in `.craftorio/project.yaml`) and Craftorio merges a run's PR/MR itself, with the project's merge method, once every required check is green and no review is pending; it never bypasses branch protection, says on the run and the PRs screen why the platform refused, sends a red check back to the CI fix path, and never merges a Fork + PR run.
