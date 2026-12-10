---
"@craftorio/engine": minor
"@craftorio/shared": minor
---

A refactor run now checks the issue's task list (`- [ ]` items) before its final review: when a task is not done it ends `partial`, naming the missing tasks, keeps the issue open and suggests `contract: change` or `feature.yaml` when the task contradicts the pinned behaviour; an issue without a task list skips the check (#548).
