---
item: 2026-11-29-modular-monolith
issue: "#172"
stage: plan
status: accepted          # accepted by the product owner on 2026-11-29, open questions as recommended
author: Claude (Code session), from the owner's request and the study of 2026-11-29
approver: Eduardo Galbiati (product owner)
date: 2026-11-29
translation: intent.pt-BR.md
---

# Intent: the engine as a modular monolith

## Problem

A run of this repository tests far more than its change needs, because the engine's folders import each other freely.

- **One cycle of 25 folders.** `packages/engine` has 348 source files in 41 areas, with 1,213 requires between areas. No file cycle exists, but 23 domains, `engine/` and `engine/run/` form one cycle: from any of them every other is reached.
- **A small change reaches hundreds of tests.** A typical engine file is reached by 179 of the 788 fast test files (median; 579 at the 90th percentile). `domains/triggers` has 2 files and 5 tests of its own, and 463 test files pass through it.
- **The runs pay for it.** In the 64 successful runs of 2026-11-25 to 2026-11-29 (62 h of work, US$ 944), the suite took 21.7% of the working time: 713 s of wall time per run (median), 460 s of it executing tests. A run changes 10 source files and selects 587 engine test files; its last round runs all 11 workspaces (14,486 tests).
- **Nothing says what a folder offers.** Every require between folders is a deep import of an internal file, so an agent changing one folder has no boundary to read up to, and a reviewer cannot tell a public function from a private one.

![Today's dependency matrix: one cycle of 25 folders](images/matrix-today.png)

Why now: the roadmap runs several runs a day on this repository, and each new domain joins the same cycle.

## Proposed outcome

- The engine's files belong to **23 modules in layers**, and a module requires only modules of lower layers. `npm run check` refuses a new require against the layers.
- Each module has **one typed public entry**; other modules use nothing else of it.
- A run that changes one module runs **that module's tests and its consumers' contract tests**, a small E2E smoke set, and nothing else. The whole suite runs at release and at night.
- The requires that break the layers today are **frozen in a list that only shrinks**, down to none: no cycle between modules is left.
- The gain is **measured**: the suite's time per run, the tests selected per run and the failures the nightly suite found that a run missed, before and after each step.

## Affected users and systems

- **The owner and the roadmap**: shorter runs, less waiting for the suite slot when runs overlap.
- **The agents of the development workflows** (developer, test writer, reviewer): a module and its neighbours' entries to read, instead of the engine.
- **The engine**: `packages/engine/domains/*`, `packages/engine/engine/*`, `packages/engine/service/*`, `packages/engine/fronts/*` and their 857 test files.
- **The tooling**: `scripts/layers.js`, `scripts/check.js`, `scripts/typecheck.js`, `scripts/contract.js`, `packages/engine/engine/affected-tests.js`, `packages/engine/engine/suite-step.js`, the suite steps of `workflows/*.yaml`.
- **Not affected**: the app's screens, the channel contract (`packages/contract`), what a user's project runs.

## Constraints

- **Engine only.** The app, the fronts' pages and the UI kit keep today's selection.
- **No rewrite.** The same files, regrouped; behaviour unchanged at every step; the channel contract's hash unchanged.
- **JavaScript with JSDoc.** No rename to `.ts`, no migration to Rust (owner, 2026-11-29).
- **No new tool.** The rule lives in `scripts/layers.js`, which already reads every require and keeps a shrinking list of exceptions.
- **Other projects are untouched.** A project without a module map keeps today's selection.
- **Never greener than true.** The whole suite still runs before a release.

## Open questions

**D1. Do the files move on disk, or only in the map?**
**Recommended:** only in the map at first (`packages/engine/modules.json`). Moving 348 files would conflict with every open run; folders follow later, module by module, when a module is converted.
**Decided (owner, 2026-11-29):** as recommended.

**D2. Where does the whole suite block?**
**Recommended:** at the release tag, as today. At night it files an issue naming the run that merged the change, and does not block the roadmap.
**Decided (owner, 2026-11-29):** as recommended.

**D3. Do the other workspaces follow?**
**Recommended:** after the last measurement. The study estimates the suite at 115 s per run if the same rule covered them, against 263 s for the engine alone, so it is worth an item of its own once this one has proved the method.
**Decided (owner, 2026-11-29):** as recommended.

**D4. How large may a module be?**
**Recommended:** at most 30 source files and 150 test files requiring it directly; `run` (41 files) and `service` (103) are split in the last step.
**Decided (owner, 2026-11-29):** as recommended.
