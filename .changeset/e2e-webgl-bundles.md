---
"@craftorio/engine": patch
---

The E2E suite's WebGL lane (`--all-lanes`, `CRAFTORIO_E2E_WEBGL=1`) builds the 3D bundles (`generated/`) before it runs, so a worktree whose dependencies came without install scripts draws the project city and the run's 3D view.
