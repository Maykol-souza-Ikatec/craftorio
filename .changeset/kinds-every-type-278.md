---
"@craftorio/shared": minor
"@craftorio/engine": minor
"@craftorio/front-build": minor
"@craftorio/front-analyser": minor
---

Each issue type runs its default workflow (#278): the kinds map covers the 11 types (docs → write-doc, build → deps, test, perf, ci, revert…), picked from the project's choice, then `.craftorio/project.yaml` `kinds`, then the bundled default; a type whose workflow is not installed runs Feature (Fix for revert) and its roadmap item says so; Project Settings lists every type with its workflow, editable. Projects without type labels behave as before.
