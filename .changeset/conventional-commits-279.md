---
"@craftorio/engine": minor
"@craftorio/shared": patch
---

Runs write Conventional Commits (#279): the engine's own commits read `chore(release): …`, `docs(release): … notes`, `chore: initial commit from <folder>`, `chore: merge …` and `test: … (#n)`; a new `commit-message` skill tells every committing agent the `type(scope)!: subject (#n)` form; the feature workflow's `commit_check` step sends a run's offending commit subjects back to the developer, unless the project keeps its own convention (`commit_convention: free` in `.craftorio/project.yaml`).
