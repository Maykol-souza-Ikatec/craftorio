---
item: 2026-12-02-frontend-modules
issue: "#172 (phase 2: frontend)"
stage: plan
status: approved          # approved by the owner on 2026-12-02, open questions D1 to D4 as recommended
author: Claude (Code session), from the owner's request and the study of 2026-12-02
approver: Eduardo Galbiati (product owner)
date: 2026-12-02
translation: intent.pt-BR.md
---

# Intent: the frontend as modules

## Problem

The front is one page. `apps/desktop/renderer/index.html` loads 234 classic scripts and 49 stylesheets
in order, and they talk through 986 globals on `window`. The test selection follows `require()`, the page
follows `<script>`: the two disagree, and a run pays for both mistakes.

- **Over-selection through shared models.** A file of `packages/shared` is loaded by the page and required
  by the engine. Changing one selects 779 test files (median), most of them the engine's: the selection
  walks the engine's graph (#172). `i18n.js` alone reaches 1,439 of the 1,921 test files.
- **Under-selection for page scripts.** A screen script selects only the tests that name its path (8,
  median); `toast.js` selects none. Yet 261 tests load the whole page through the page harness
  (`packages/ui-kit/test/renderer-app-harness.js`) and execute every script.
- **Two hubs.** `app.js` is used by 134 files (`esc`, `errMsg`, `$`, `showToast`, `showView`…) and calls
  back into the run kit and two screens; the catalogs (`en.json`, `pt-BR.json`: 8,515 keys, 1.3 MB) are
  read by 91 tests and edited by most UI runs.
- **The runs.** 86 suite rounds that touched the UI, 2026-11-25 to 2026-12-02, selected 884 test files and
  took 469 s (medians). The front itself (index.html, screens, kit) brought 3.7% of those files; the engine
  files changed in the same run 58%, shared models 14%, the catalogs 8%. 77 of the 86 rounds also changed
  engine files: a UI run is a full-stack run.

![Today: one page, one global scope](images/today-page.png)

![Tests selected by a one-file change](images/reach-per-file.png)

Why now: the E2E suites were just split per screen (#217–#221), which gives the module boundaries for free,
and #172 is about to change how a run selects tests: the front should join that rule, not keep a second one.

## Proposed outcome

- Every front file belongs to **one of 33 modules in 6 layers**: one module per E2E screen suite, a home
  per front, the shell frame, the run kit, the design kit, the page API, models and i18n.
  `npm run check` refuses a new global use or require against the layers.
- A test that drives a screen **loads that screen's modules**, not the page; the selection knows which.
- Each module has **its own catalog namespace**; a text change selects the tests of the modules that own it.
- Each screen has a **contract test with the channels it calls**, checked against `packages/contract`.
- A run that changes a screen runs **its module's tests, its consumers' contract tests, the E2E
  suites of the changed screens (#218)**; the whole unit and E2E suites run at release and at night, as #172 decided.
- The gain is **measured** with the scripts of this study, before and after.

## Affected users and systems

- **The owner and the roadmap**: shorter UI runs once the engine side lands too (estimate: suite −19% to
  −28% on UI rounds), and page tests that run when the page they test changes.
- **The agents** (developer, test writer, reviewer): a screen and the public globals of the layers below it
  to read, instead of 234 scripts.
- **The front**: `fronts/*/views`, `packages/ui-kit`, `packages/shared/i18n*`, `apps/*/renderer`, their
  714 test files and the page harnesses.
- **The tooling**: `scripts/layers.js`, `scripts/dep-map.js`, `scripts/source-tree.js`,
  `scripts/generated-files.js`, `packages/engine/engine/affected-tests.js` and `test-reads.js`,
  `packages/contract/page-globals.js`, `jsconfig.pages.json`, `e2e-suites.json`.
- **Not affected**: what the user sees; the channel contract's hash; projects other than Craftorio.

## Constraints

- **No rewrite, no bundler.** Classic scripts stay; a module is a list of files and the globals it offers.
- **JavaScript with JSDoc**, as #172 decided; the page's types stay in `jsconfig.pages.json`.
- **No new tool.** The rule extends `scripts/layers.js`, which `scripts/dep-map.js` already feeds with the
  page's globals.
- **Engine rules are #172's.** The front adds its modules; the engine side, `service` included, follows #172.
- **Never greener than true.** The whole suite still runs before a release.

## Open questions

**D1. Phase 2 of #172 or a new epic?**
**Recommended:** phase 2 of #172. Alone, front modules save about 7% of the UI rounds' suite time; with the
engine modules, 19%, and 28% with `service` split by screen. The gain is in the pair.
**Decided (owner, 2026-12-02):** as recommended.

**D2. Is a module an E2E suite?**
**Recommended:** yes: 23 of the 24 screen suites of `e2e-suites.json` (exploratory left out; `runs-list`
folds into the run kit, since its one page file is used by 16 others), plus the homes and the base modules. One map for unit tests, E2E and ownership; a suite split later splits its module.
**Decided (owner, 2026-12-02):** as recommended.

**D3. Does index.html become generated?**
**Recommended:** yes, from the module map, committed and checked by the `generated` rule, as `contract.json`
is. The page harness then loads a module's list instead of parsing the page.
**Decided (owner, 2026-12-02):** as recommended.

**D4. Are the catalogs split on disk?**
**Recommended:** first by namespace in the map (124 namespaces: 81 belong to one module); the files split
later, behind a generated merged catalog, so runs that are open keep editing one file meanwhile.
**Decided (owner, 2026-12-02):** as recommended.
