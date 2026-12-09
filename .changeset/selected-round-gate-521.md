---
"@craftorio/engine": minor
---

A run's selected tests are now its suite gate: when they pass, the run merges without a whole-suite round. The whole suite still runs when the selection reaches most of the suite, changes a shared root or cannot be computed, when a run sets `suite_scope: full` (Feature, Fix, Chore, Refactor), at release, and every night on main (#521).
