# The record docs and record release steps (#702, #304)

How the SDLC post-flow records a run in its work item's documents without a model: sdlc-record and sdlc-test's `record_docs`, sdlc-release's `record_release`.

- A **record docs step** (`type: record_docs`, no agent, no model call, #702; `runRecordDocsStep` →
  `packages/engine/engine/record-docs-step.js`): the SDLC post-flow's record of a successful Code &
  Build run in its work item's documents (`<folder>/<item>/`, `docs/work` by default), in the run's own worktree. #290: with the project's documents in another repository, `sdlc-record`'s worktree is that repository (`docs_repo` / `docs_branch`) and `folder` its `docs_folder` (e.g. `intents/`); the chain also starts when the run's issue is listed in an item's front matter `issues:` / `issue:` (`work-item.js` `findItemByIssue`), the Progress row is the one whose Step cell or Issue column names the issue, and the item's `intent.md` (and `intent.pt-BR.md`) `stage` becomes `building` with a `state_note` of the done steps, in the same commit. It reads
  only the step's inputs: `item`, `run`, the run's declared `evidence` output, `merged_commit`,
  `pr_url`, `issues`. It writes plan.md's `## Progress` row (done, the run, the commit or the PR; every
  row done → `status: built`, the reader then shows the item in Test; #313 a plan with no Progress table
  first gets one, a row per numbered step of `## Order of work`, else per issue of the run, in both
  languages) and one test.md row (EN and
  pt-BR: run, unit and E2E counts, screenshots taken or the run's reason for none, axe findings, never
  an empty cell; `status: collecting`; an item without test.md gets it from the skeleton), copies the
  screenshots to `images/` (a name an earlier run's image has becomes `<run>-<name>`), runs DocModel's
  lint (`lintDoc`, `lintTranslation`) on every document first (a problem writes nothing: `status:
  invalid`), then makes one docs commit (a docs commit runs no tests, #695). With `stage:` (in review
  | passed | failed) it records the Test stage instead: test.md's status and the run's summary.
  `sdlc-record` merges `local` only: a project that works with PRs starts it once its PR merged
  (#341: `merged_commit` is the PR's merge commit); #358 in Remote mode (`pr_url` set, documents in the
  product repository) its `push_docs` pushes the local base after the record, whatever `docs_push` says:
  first rebased on origin/<base> (the merged PR; a conflict pushes nothing), the content check, never
  forced. In Local mode the record stays a local commit until the owner pushes it. An issue titled with
  the pt-BR step's short name (plan.pt-BR.md) matches that row as well as the English one.
  Output `{ kind: 'record_docs', status: recorded | invalid, commit, files, problems, built, message }`.
  Used by `sdlc-record` (one step, then the merge the project works with) and `sdlc-test` (the full
  suite with coverage, the full E2E with `@visual` baselines, the ui_reviewer against the spec's
  mockups, evals, then `in review` and the code owner's `human_approval` gate: approve → `passed`,
  reject → `failed` and fix issues). sdlc-test is started from the Roadmap on a built item only
  ("Start Test"), never by a chain.
- A **record release step** (`type: record_release`, no agent, #304; `runRecordReleaseStep` →
  `recordRelease` in `record-docs-step.js`): `sdlc-release`'s step after the recorder, in the documents'
  location (the run's worktree is `docs_repo` when the project keeps its documents elsewhere, `docs_folder`
  the work items' folder). It reads `item`, `version` and `issues` (the recorder's output): when every issue
  the item's `intent.md` lists is in the release (or already done in plan.md's Progress), `intent.md` and
  `intent.pt-BR.md` get `stage: released` and `release: "<version>"`, after DocModel's lint, in one commit
  `docs(<item>): released <version>`. An issue still to ship, or no version: `skipped`, nothing written.
