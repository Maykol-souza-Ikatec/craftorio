---
item: 2026-12-02-frontend-modules
issue: "#172 (phase 2: frontend; sub-issues below)"
stage: build
status: approved          # approved by the owner on 2026-12-02, open questions D1 to D4 as recommended
spec: spec.md (approved)
date: 2026-12-02
translation: plan.pt-BR.md
---

# Plan: the frontend as modules

Ten steps, one issue each. Every step leaves main green and can stop there. Step 6 waits for #175
(the engine's selection by module), step 10 for #218 (the E2E suites of the changed screens).

```mermaid
flowchart LR
  A[1 · Map and report] --> B[2 · Globals rule<br/>and ratchet]
  A --> C[3 · Tests with owner]
  A --> D[4 · Harness by module<br/>generated page]
  A --> E[5 · Catalog namespaces]
  C --> F[6 · Selection by module]
  D --> F
  E --> F
  B --> G[7 · Break app.js<br/>no cycle]
  G --> H[8 · Typed public globals]
  H --> I[9 · Screen contracts]
  F -.-> J[10 · Measure, one map<br/>with #218]
```

## Order of work

1. **Module map and report (#239).** `fronts/modules.json`: each front file's module and layer, each module's
   files, offered globals and channels; `scripts/dep-map.js` prints the module matrix.
   **Files:** `fronts/modules.json`, `scripts/source-tree.js`, `scripts/dep-map.js`, `scripts/check.js`.
   **Done when:** the 308 front files map to 33 modules; an unmapped file fails `npm run check`; the report
   prints 1,109 uses and 56 against the layers.
2. **Globals rule with a ratchet (#240).** The `modules` rule of #173 reads page globals too.
   **Files:** `scripts/layers.js`, `apps/desktop/test/layers-345.test.js`.
   **Done when:** a new upward or screen-to-screen global use fails the check naming file, global and
   modules; the 56 are frozen with a reason; a stale entry fails until removed.
3. **Every front test in its module (#241).** The 714 front tests go to `fronts/<front>/test/<suite>/` and
   `packages/ui-kit/test/<module>/`; a guard for tests with no owner. One PR per front.
   **Files:** the test folders, `test/test-suite-layout-305-306.test.js`, `docs/agents/testing.md`.
   **Done when:** every front test has one owner module; `build/home`'s 48 unowned tests are placed.
4. **Page harness by module, generated page (#242).** `loadApp({ modules })` loads the base layers and the named
   modules; `index.html`'s lists are generated from the map; `test-reads.js` maps a page test to its
   modules' files.
   **Files:** `packages/ui-kit/test/renderer-app-harness.js`, `agent-chat-page-harness.js`,
   `fronts/plan/test/discovery-board-harness.js`, `apps/*/renderer/index.html`,
   `scripts/generated-files.js`, `packages/engine/engine/test-reads.js`.
   **Done when:** a change to `toast.js` selects the page tests that load it (0 today); the page is
   byte-identical to today's after generation.
5. **Catalog namespaces (#243).** Each of the 124 namespaces has an owner in the map (81 single, 25 shared by two
   or three, 12 common); a changed key selects its owners' tests.
   **Files:** `fronts/modules.json`, `packages/engine/engine/affected-tests.js`,
   `apps/desktop/test/i18n-catalog-check-329.test.js`.
   **Done when:** a key change in `backlog.` selects `build/backlog`'s tests and the catalog guards, not
   the 91 tests reading `en.json`.
6. **Selection by module in runs (#244).** The front joins #175's `scope: module`: own tests, consumers'
   contracts, screens of a changed channel schema, guards.
   **Files:** `packages/engine/engine/affected-tests.js`, `suite-step.js`, `workflows/*.yaml`.
   **Done when:** the replay of the 86 UI rounds of this study selects the estimated sets; whole suite at
   release and night unchanged.
7. **Break `app.js`, no cycle (#245).** A boot registry for the run kit's inits; `esc`, `$`, `errMsg` to the
   design kit; navigation to settings and dashboard through the frame.
   **Files:** `packages/ui-kit/app.js`, `view-registry.js`, the run kit, the 13 callers of settings.
   **Done when:** the frozen list is empty; no module cycle; `app.js` used by fewer than 40 files.
8. **Typed public globals (#246).** One entry per module with `// @ts-check` and JSDoc, typed in
   `page-globals.js`; reading an unoffered global is a violation, with a ratchet.
   **Files:** each module's entry, `packages/contract/page-globals.js`, `jsconfig.pages.json`.
   **Done when:** the base modules and five screens are typed; `npm run typecheck` passes.
9. **Screen contracts (#247).** `contract.test.js` per screen: its channels exist, its page tests' fake answers
   match each channel's schema; a channel's schema hash selects its screens.
   **Files:** `fronts/*/test/<suite>/contract.test.js`, `packages/ui-kit/test/helpers/screen-contract.js`,
   `scripts/contract.js`.
   **Done when:** the 61 channels called by several screens are covered first; a schema change selects
   exactly the screens that call it.
10. **Measure, one map with #218 (#248).** The study's measurement becomes a repository script; #218's changed
    files → E2E suites mapping reads the module map, so the two never disagree.
    **Files:** `scripts/front-module-metrics.js` (new), `scripts/e2e-screens.js` (#218), `scripts/check.js`.
    **Done when:** the script reproduces the baseline within 10% (884 files, 469 s per UI round; suite per UI
    run 554 s modelled, 507 s measured, median); numbers posted on #172 after steps 4, 6 and 7.

> [!NOTE]
> **Expected (estimate):** suite time on UI rounds 11.7 h → 10.9 h after step 6 alone; with #172's engine
> modules 9.5 h; with `service` split by screen (#179) 8.5 h. Per UI run, 554 s → 340 s at best: about
> 3.6 minutes of a 65-minute run.

## Risks

> [!WARNING]
> **Step 3 moves 714 files** and step 4 rewrites the page's lists: they land alone, front by front, when the
> roadmap is quiet.

> [!WARNING]
> **Step 4 selects more page tests** (182 per UI round, median): it closes a hole, and costs time until the
> smaller harness makes each page test faster.

> [!WARNING]
> **Step 7 is the real work**: 56 uses to undo, most in `app.js`; each base module lands in its own PR.

## Progress

| Step | Status | Run | Commit / PR |
|---|---|---|---|
| 1. Module map and report (#239) | not started | | |
| 2. Globals rule with a ratchet (#240) | not started | | |
| 3. Every front test in its module (#241) | not started | | |
| 4. Page harness by module, generated page (#242) | not started | | |
| 5. Catalog namespaces (#243) | not started | | |
| 6. Selection by module in runs (#244) | not started | | |
| 7. Break `app.js`, no cycle (#245) | not started | | |
| 8. Typed public globals (#246) | not started | | |
| 9. Screen contracts (#247) | not started | | |
| 10. Measure, one map with #218 (#248) | not started | | |
