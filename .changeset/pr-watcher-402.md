---
"@craftorio/engine": minor
"@craftorio/shared": minor
---

A deterministic PR watcher follows a run's pull request (#402): each poll reads the PR/MR's jobs, logs, conflicts, review comments and base on GitHub and GitLab without a model, and the `ci` agent is woken only when something changed that needs it (a failed job with its log, a conflict, a new review comment, the base moved with the PR behind), once per event. An infrastructure failure is re-run once before any agent turn, and the run's Merge station says why the watcher woke the agent or kept waiting.
