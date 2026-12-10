# Open ideas / backlog

Read this when planning new work, to avoid redoing a discussion. Ideas the owner already decided
(built or ruled out) are in [decisions.md](decisions.md), not here.

- Dynamic model roles: role → provider/model map with fallbacks when a CLI is missing or over
  budget (discussed, not built; the owner accepted requiring all three CLIs for now). Portable
  permissions → per-provider flags is done: `capabilities` ([capabilities.md](capabilities.md)).
- JSDoc or `.ts` (#52): measured in [docs/typescript-comparison-2026-11.md](../typescript-comparison-2026-11.md),
  the owner's decision is open.
- Ticket slicer / planner step feeding fan-out implementers; arena "design-sketch" runs.
- Pop-out window for the supervisor chat; free-text feedback on the arena's gates (redo); the engine supports it now.
- Arena ideas not done: rubric hidden from contenders, contenders configurable by input.
- Visual builder (#26) follow-ups: draw loops, parallel desks, output schemas and custom inputs;
  drag to reorder; show the builder's robots in the run chat.
- Analytics screen (#27): the per-turn context metrics are in `summary.context` of every run, the
  active / waiting / stalled time per step in `summary.timing`.
- Idle agents (#46 → #41): the `agent_idle` warning wakes the supervisor (wait / interrupt) only on
  a step's turn, not on delegated turns; there is no UI for the `idleWarningMinutes` setting.
- Worktree follow-ups: see [worktrees.md](worktrees.md).
- Local merges not pushed (#89, done): `packages/engine/domains/local/local-push.js` (`localStatus` / `pushBase` /
  `updateAndPush`), cached per project in `<workspace>/backlog/<id>.local.json`, column `local` in
  `linkRuns`. The project auto-push left with #630: in Local mode the feature and fix workflows push
  the base as their last step (`push_main`, an engine step since #861: `type: push_base`, no agent).
  The Backlog's Push and that step share `pushBase`, so an origin that is a local folder is synced the
  same way from both (see [worktrees.md](worktrees.md), Local workflows). A conflict of Update and push goes to a
  run (`backlog:resolve-push`, task from `conflictTask`) of the last local workflow of the project:
  its developer merges `origin/<base>` into the run's branch (a merge, so the local commits stay and
  the next push is a fast-forward), then review, tests and the local merge. Not done: if the local
  base moves while that run works, `mergeLocally` rebases the branch and flattens the merge (the
  next push is rejected again); the Update and push
  rebase runs in the checkout where the base is checked out, so it refuses when that checkout has
  uncommitted changes.
- One run's figures (#228): `packages/engine/domains/run/run-analysis.js` `runFigures` (cached in the index, `run_figures`)
  feeds Analytics › Run; the roadmap estimates (#206, #215) still compute their own durations and
  costs, so the two can disagree. Next: move the estimates onto `runFigures`.
- 24/7 meter (#188): a paused roadmap or a stall counts as blocked only inside a Night watch window
  (from its incident log); outside it, nothing records the pause, so that time counts as no work.
- Untested production files (#306): the follow-ups (one issue each, not filed yet) and the map's
  blind spot for the service loader are listed in [simulated-runs.md](testing/simulated-runs.md), "Production files no
  test reaches".
- Reorganisation into an engine package and modular fronts (Project Analyser, Code & Build,
  Design & Plan, AI; Settings as the shell): measurements, target layout, phased plan and the
  owner's open decisions in [docs/reorganisation-study-2026-10.md](../reorganisation-study-2026-10.md);
  `scripts/dep-map.js` re-measures.
- A step registry the fronts contribute (phase 4 of the reorganisation, #590): the engine's machine
  steps call four domain modules that a front's screens also read (`supervisor`, `release-city`,
  `project-map`, `refactor-proposals-run`), so they stay in the engine kernel and a bundled workflow
  runs on any engine whatever fronts it ships. The day a front ships a workflow of its own, its
  `engine/` could register the steps that workflow needs (`fronts.md`, "What stays in the engine
  kernel"), and a one-front engine would refuse a workflow whose steps no served front provides.
- First project onboarding (#628, epic; phases #629-#634): a four-step wizard, ways of working as
  Local or Local + remote with CI as its own axis, feature / fix / release workflows, a per-project
  work model aligned with Anthropic's AI-native SDLC, and last a Monitor menu group. Intent accepted
  and spec signed off on 2026-10-31: the artifacts are in
  [craftorio-docs intents/2026-10-31-first-project-onboarding/](https://github.com/eduardogalbiati/craftorio-docs/blob/main/intents/2026-10-31-first-project-onboarding/spec.md), the proposal with
  the options in [docs/first-project-onboarding-proposal-2026-10/](../first-project-onboarding-proposal-2026-10/README.md).
  The implementing run records the decisions in decisions.md.
- Write doc (#636, epic): one living document per work item in the project's `docs/work/<item>/`,
  along the AI-native SDLC stages (intent.md, spec.md, plan.md, test.md, deploy.md, maintain.md,
  each an English source with a pt-BR translation beside it, plus
  images/), with markdown as the only source, read through the document reader (no rendered HTML
  committed). Plan and Design are written by a writer, edited in the app by selecting a passage on
  the rendered page and asking in a side chat, reviewed per request and with anchored notes, and
  approved at a human gate; the workflows fill in the other stages. The Planning workflows become
  `write-doc` + `issue`. The proposal, its decisions D1-D16 and the phased plan:
  [docs/write-doc-proposal-2026-10/](../write-doc-proposal-2026-10/README.md) (also in pt-BR).
  Waiting for the owner's decisions.
- Project mockups (#625, epic): high-fidelity screens of any project, built from its existing
  design system (detected or imported) or a kit read from its code, edited by selection and a side
  chat. Intent accepted and spec signed off on 2026-10-31:
  [craftorio-docs intents/2026-10-31-project-mockups/](https://github.com/eduardogalbiati/craftorio-docs/blob/main/intents/2026-10-31-project-mockups/spec.md) (decisions D1-D18). It builds on
  the write doc's shared artifact editor (#636), so its Build starts after that editor exists.
- Documentation agent (#658, epic): a final step in feature / fix / release that keeps each item's
  `docs/work/<item>/` files current (plan Progress, test, deploy, CHANGELOG), then maintain.md,
  milestones and incident intents; a new onboarding option turns it on. Its own item, not part of
  the onboarding spec (owner, 2026-10-31): intent proposed in
  [craftorio-docs intents/2026-10-31-documentation-agent/](https://github.com/eduardogalbiati/craftorio-docs/blob/main/intents/2026-10-31-documentation-agent/intent.md). Depends on the
  onboarding's phases 2 and 5 (#630, #633).
- Possible app regressions found by the E2E journeys (#220), not confirmed on main and not filed yet:
  ex-quarantine checks run on 2026-12-02 failed against the app and were dropped from E2E, each with
  a comment in its feature file. (1) #238: a disabled Archive item no longer shows its reason in the
  issue menu (only its tooltip, `fronts/build/test/backlog/renderer-backlog-archive.test.js`). (2) #647: the
  unreviewed queue's change row has no "Undo this change" (`doc-undo-change`, still checked by
  `fronts/plan/test/documents/renderer-docs-mockups-671.test.js`). (3) #603: the gate card loses its choices once
  live updates stop, so a gate already answered elsewhere cannot be answered again (only
  `fronts/build/test/run/renderer-run-gate-answer-603.test.js` checks "already answered"). (4) #809: the PR
  monitor's Comments tile reads "0 unanswered" for 2 seeded comments (`run-pr-monitor-809.feature`).
- feature.yaml's groups count an environment failure as a Develop round (#209, found by #306, not
  filed yet): `check_environment` and `check_failed` sit in Validate, so the trail warm_up, develop,
  rule_check, check_environment, rule_check, check_failed, develop reads Develop rounds [1, 2, 3]
  instead of staying in round 1 (the removed ai-development heroes kept them in Develop). The `todo`
  test in `packages/engine/test/run/run-progress.test.js` waits for the fix.
- A new documents repository created by Craftorio (#304 follow-up, not filed yet; the owner chose a
  follow-up issue): the wizard offers Another repository › A new one (public, or private locked down
  like craftorio-docs), but `projects:update` refuses `{ docs: { mode: 'new' } }` with instructions
  (`packages/engine/domains/project/projects.js`, `cleanDocs`). Left to define: what the lockdown is
  (branch protection, who may push, visibility), creating it with `gh`/`glab repo create` from
  `machineRemote` (`service/areas/project-onboarding.js`), registering it as a project and saving
  `{ mode: 'repo', project }`; a visible failure when the CLI is not signed in or in simulation.
