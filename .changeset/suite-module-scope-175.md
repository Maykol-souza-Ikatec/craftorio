---
"@craftorio/engine": minor
---

A suite step's new `scope: module` (#175, feature.yaml's default through the `suite_scope` input) runs, every round, the tests of the changed modules (packages/engine/modules.json) and of their direct consumers, the changed and guard tests, and the other workspaces' tests by the import graph, without a whole suite before the merge; a project without the module map, or a change in no module, selects as `scope: affected`. `scripts/affected-tests.js --scope module` prints it.
