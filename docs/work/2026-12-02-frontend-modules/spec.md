---
item: 2026-12-02-frontend-modules
issue: "#172 (phase 2: frontend)"
stage: design
status: approved          # approved by the owner on 2026-12-02, open questions D1 to D4 as recommended
intent: intent.md (approved)
approver: Eduardo Galbiati (product owner, tech lead)
date: 2026-12-02
translation: spec.pt-BR.md
---

# Spec: the frontend as modules

The same scripts, regrouped in 33 modules. A module uses only the public globals of the layers below it.

![33 front modules in 6 layers](images/layers-proposed.png)

## Requirements

**R1. Module map.** `fronts/modules.json` gives every front source file (fronts, UI kit, shared models,
catalogs, the apps' page folders) one module, every module one layer, its files, the globals it offers and
the channels it calls. A screen module is an E2E suite of `e2e-suites.json`. A file in no module fails
`npm run check`.

**R2. Layers checked.** A script that reads another module's global, or requires its file, from the same or
a higher layer fails `npm run check`, naming both files and the global, unless it is in the frozen list.
Screens never use each other.

**R3. Ratchet.** The frozen list starts with today's 56 uses (41 upward, 15 screen to screen) of 1,109 and
only shrinks; an entry no file has any more fails until it leaves the list.

**R4. Tests have an owner.** Every front test file belongs to a module, by folder
(`fronts/<front>/test/<suite>/`, `packages/ui-kit/test/<module>/`). A test with no owner fails the check.

**R5. Page tests load their modules.** The page harness loads the base layers and the modules a test names
(`loadApp({ modules: ['build/backlog'] })`), not the 234 scripts. The selection reaches a page test when a
file of those modules changes.

**R6. Generated page.** `index.html`'s script and stylesheet lists are generated from the map, per app,
and checked by the `generated` rule.

**R7. Catalog namespaces.** Each catalog namespace (the key prefix, `backlog.`, `run_list.`…) belongs to
one module, or to `base/i18n` as common. A changed key selects its owner's tests and the catalog guards.

**R8. Typed public globals.** Each module offers its globals from one entry with `// @ts-check` and JSDoc,
typed in `packages/contract/page-globals.js`; another module reading a global the entry does not offer
fails the check, with a ratchet.

**R9. Screen contracts.** Each screen module has `contract.test.js`: every channel it calls exists in
`packages/contract`, and the fake answers its page tests give match the channel's schema. A channel whose
schema hash changes selects the tests of every screen that calls it.

**R10. Selection by module.** A run's suite runs: the changed modules' tests; their consumers' contract
tests (their whole tests when the public globals' hash changed); the screens calling a changed channel
schema; the guards; the tests that read a changed path. The engine side follows #172 (R5 there).

**R11. E2E by screen.** A run's E2E runs `@issue-<n>`, `@smoke` and the suites of the changed screens, as
#218 decided; the changed files map to suites through the module map, so modules and E2E suites never drift
apart. All suites run at release and at night.

**R12. No cycle.** The frozen list of R3 reaches zero: no module uses a higher layer or a sibling screen.

**R13. Measured.** The study's scripts print the graph's and the runs' numbers; posted after R5, R10 and R12.

## Design

![Proposed modules: who uses whom](images/matrix-proposed.png)

| Layer | Modules | Made of | Files |
|---|---|---|---|
| 5 | `shell/composition` | `apps/desktop/renderer`, `apps/web/renderer` (the generated page) | 5 |
| 4 | 23 screens + 3 homes | `fronts/*/views/*` by E2E suite; `ui-kit/views/*`; `fronts/*/<front>-home.js` | 159 |
| 3 | `base/run-kit` | the UI kit's run parts: run list, meta, gates, live turn, run 3D, start drawer, inputs | 48 |
| 2 | `shell/frame` | `app.js`, view registry, navigation, menus, toasts, dialogs, notifications | 20 |
| 1 | `base/design-kit`, `base/page-api` | select, status pill, date range, viewers, `style.css`; `window.api` | 17 |
| 0 | `base/models`, `base/i18n` | `packages/shared` (#172's layer 0); `i18n.js` and the catalogs | 59 |

The largest screens: `analyser/city-and-quality` (29 files, 68 tests), `build/backlog` (15, 99),
`build/project-wizard` (14, 35), `build/run` (12, 55). What crosses the layers today, and how it goes:

| Use against the layers | Uses | How it goes |
|---|---|---|
| `app.js` → run kit (`initStartDrawer`, `initUsageWidget`, `noteRunMeta`, `initSupervisorDrawer`…) | 25 | a boot registry: each module registers its init; the frame calls the list |
| frame, kit and screens → `settings` (`showSettingsTab`, `Settings`) and `dashboard` (`renderDashboard`) | 13 | navigation through the frame (`showView('settings', { tab })`) |
| `run-list.js` → `workflows.js`; `projects` → `workflows` | 5 | the shared piece moves down to the run kit |
| start drawer, `arena`, `duo` → `Setup`; `command-hint.js` → terminal dock | 5 | `Setup`'s CLI check moves to the run kit; the hint asks the frame |
| `toast.js`, `image-viewer.js` → `app.js` (`esc`, `errMsg`), `image-viewer.js` → `ArtifactMenu` | 4 | `esc`, `$`, `errMsg` move to the design kit; the menu is passed in |
| `run.js` → city agents and release (`ProjectCityAgents`) | 2 | the run screen receives them through the registry |
| shared models → page globals (`StatusPill`, `$`) | 2 | the page-only branch moves to the page side |

The 8-module cycle (frame, run kit, design kit, models and four screens) closes on these uses.

What a run tests, before and after:

```mermaid
flowchart LR
  A[1 · Change<br/>screen + channel + texts] --> B[2 · Own tests<br/>of the changed modules]
  B --> C[3 · Consumers<br/>contract tests]
  C --> D[4 · Screens of a<br/>changed channel schema]
  D --> E[5 · Guards and E2E<br/>of the changed screens]
  E -.-> F[6 · Whole suites<br/>release and night]
```

![Why a UI run selects ~900 test files](images/selection-sources.png)

![Suite time of the UI rounds by scenario](images/suite-scenarios.png)

> [!NOTE]
> Today is measured on 86 real UI rounds. The scenarios are estimates: a module's tests approximated by the
> tests that import, read or name its files; the engine's per #172 (tests that require the module); one
> contract file per consumer module; time as 59 s + 0.56 s per test file, fitted on 241 rounds.

- **The rule** lives in `scripts/layers.js`, with the globals `scripts/dep-map.js` already finds.
- **The page harness** reads the map instead of `index.html`; `test-reads.js` learns that a page test reads
  its modules' files.
- **The catalogs** keep one merged file per language for the page; the split per namespace is generated.
- **The images** are drawn as SVG (`images/*.svg`, the sources); the PNGs beside them are rendered from them for the site.

## Areas of concern

> [!WARNING]
> **Alone, the gain is small.** Front modules save about 7% of the UI rounds' suite time: they cut the
> catalogs and index.html but add the page tests the harness runs today without being selected (182 per
> round, median). The gain is with #172: 19%, and 28% with `service` split by screen.

> [!WARNING]
> **Global names.** The checker matches identifiers, not scopes: a local `esc` can look like the global.
> The frozen list is reviewed by hand once; typed entries (R8) remove the guesswork.

> [!WARNING]
> **The page shares state.** `window.api`, `localStorage` and the frame's state are everybody's; a contract
> per module does not see one screen breaking another through them. The E2E suites of the changed screens (#218) run in every run.

> [!NOTE]
> **Moving 714 test files** (R4) conflicts with open branches: one PR per front, with few runs open.

## Decisions

The owner approved the intent's open questions on 2026-12-02, as recommended:

| Question | Decision (owner, 2026-12-02) |
|---|---|
| D1 | Phase 2 of #172, not a new epic |
| D2 | A module is a screen E2E suite of `e2e-suites.json` (R1) |
| D3 | `index.html` is generated from the module map (R6) |
| D4 | The catalogs split by namespace in the map first, the files later (R7) |

## Open questions

**D5. Do the homes and the shell screens stay apart?**
**Recommended:** yes for now (`build/home` has 48 tests with no screen named: their owner is found in R4).

**D6. Do shared models get owners among the screens?**
**Recommended:** not in this item. They stay #172's layer 0; a model one screen uses moves to it later.
