---
item: 2026-11-29-modular-monolith
issue: "#172"
stage: design
status: signed off        # signed off by the owner on 2026-11-29, open questions as recommended
intent: intent.md (accepted)
approver: Eduardo Galbiati (product owner, tech lead)
date: 2026-11-29
translation: spec.pt-BR.md
---

# Spec: the engine as a modular monolith

The same files, regrouped in 23 modules. A module requires only modules below it.

![23 modules in layers](images/layers.png)

## Requirements

**R1. Module map.** `packages/engine/modules.json` gives every engine source file one module and every module one layer. A file in no module fails `npm run check`.

**R2. Layers checked.** A require from a module to one of the same or a higher layer fails `npm run check`, naming both files, unless it is in the frozen list.

**R3. Ratchet.** The frozen list starts with today's violations (75 of 1,101 requires) and only shrinks; an entry no file has any more fails until it leaves the list.

**R4. Tests have an owner.** Every engine test file sits in `test/<module>/`. A test with no owner fails the check.

**R5. Selection by module.** A run's suite runs the changed modules' tests, their direct consumers' tests, the repository guards and the tests that read a changed path. The final round uses the same selection.

**R6. Whole suite.** It runs at the release tag and at night. A failure at night files an issue naming the run that merged the change.

**R7. Typed public entry.** Each module has one entry file with `// @ts-check` and JSDoc on every export. A require of another module's internal file fails the check, with a ratchet (1,101 today).

**R8. No cycle.** The frozen list of R3 reaches zero: no module requires a higher layer.

**R9. Contract tests.** Each module has `test/<module>/contract.test.js`, which checks every export of its entry against its declared type, and a hash of the entry. With the hash unchanged, a run runs the consumers' contract tests instead of their whole tests.

**R10. Module size.** No module has more than 30 source files or more than 150 test files requiring it directly: `run` and `service` are split by feature.

**R11. Measured.** A script prints the graph's and the runs' numbers; they are posted on #172 after R5, R8 and R9.

**R12. Fallback.** A project without a module map, and a changed file in no module, keep today's selection.

## Design

Today's matrix has no order that makes it triangular. With the proposed modules ordered by layer, almost everything falls below the diagonal: what is left above it is the frozen list.

![Today: one cycle of 25 folders](images/matrix-today.png)

![Proposed: 23 modules ordered by layer](images/matrix-proposed.png)

| Layer | Modules | Made of |
|---|---|---|
| 11 | `transport` | `server/`, `control/`, `bin/` |
| 10 | `service` | `service/`, `fronts/` |
| 9 | `po`, `night` | the two domains |
| 8 | `roadmap`, `oracle`, `refactor` | the three domains |
| 7 | `backlog`, `security`, `releases`, `triggers`, `chat`, `monitor` | the six domains |
| 6 | `run` | `engine/run/`, the workflow executor, `domains/run`, `domains/supervisor` |
| 5 | `checks`, `workflow`, `insights` | the suite, check and test-selection steps; `domains/workflow`; `usage` + `analytics` |
| 4 | `project`, `agents` | `project` + `discovery` + `local` + `seed`; `domains/agents` |
| 3 | `providers`, `worktree`, `evidence` | the AI CLIs; git worktrees; evidence and screenshots |
| 2 | `workspace` | `workspace` + `session` + `account` |
| 1 | `platform` | `machine` + `cli`, processes, shell |
| 0 | `shared` | `packages/shared` |

What a run tests, before and after:

```mermaid
flowchart LR
  A[1 · Change<br/>10 files, 3 modules] --> B[2 · Own tests<br/>of those modules]
  B --> C[3 · Consumers<br/>contract tests]
  C --> D[4 · Guards and smoke<br/>as today]
  D -.-> E[5 · Whole suite<br/>release and night]
```

![Engine test files a run executes](images/tests-per-run.png)

![Suite time per run](images/suite-per-run.png)

> [!NOTE]
> Today is measured on 57 real runs. The three scenarios are estimates: a module's tests approximated by the tests that require it directly today, time as 15.4 s + 0.337 s per test file (fitted on 146 real rounds).

- **The rule** lives in `scripts/layers.js`, beside the layers rule of #345 and with the same shrinking list.
- **The contract** of a module is the JSDoc of its entry; its hash is written by `npm run contract`, as the channel contract's is.
- **The selection** is a new mode of `packages/engine/engine/affected-tests.js`, used by the suite step's `scope: module`.
- **The service** loads its areas by listing a folder; the map declares those as requires of `service`.
- **The cycle** goes with two moves: a step registry (the run stops requiring `security`, `releases` and `refactor`; their steps register themselves) and utilities moved down a layer.

## Areas of concern

![Where a run's time goes](images/run-time-shares.png)

> [!WARNING]
> **The ceiling is about 10% of a run's time.** The suite is 21.7% of it and at best loses three quarters. The gain is machine time, not tokens: the suite calls no model.

> [!WARNING]
> **A bug can pass a run and show at night.** Fewer tests per run is the point. Mitigation: R6, and counting what the nightly suite catches (R11).

> [!WARNING]
> **Shared state.** The service's single `ctx`, the workspace on disk and the SQLite index are everybody's; a function contract does not see one module breaking another through them. Mitigation: the smoke E2E stays in every run.

> [!WARNING]
> **Cross-cutting changes.** One run in six touches six modules or more (i18n, a new run field) and still runs almost everything.

> [!NOTE]
> **Moving 326 test files** (R4) conflicts with open branches: it lands in one PR, with few runs open.

## Decisions

| Requirement | Decisions |
|---|---|
| R2, R3 | D1, D2 |
| R7, R9 | D3 |
| R5, R6 | D4 |

### D1 · How the boundaries are enforced
- [x] **A · Extend `scripts/layers.js`** · decided by the owner
  - **+** Already reads every require, lazy ones included, and keeps a shrinking list.
  - **+** No new dependency; `npm run check` already runs it.
  - **−** The report is ours to write.
- [ ] **B · dependency-cruiser or eslint-plugin-boundaries**
  - **+** Rules and graphs out of the box.
  - **−** A second source of truth beside the layers rule; ESLint is not in the repository's check.

### D2 · How to get there
- [x] **A · Ratchet: freeze the 75 violations, never grow** · decided by the owner
  - **+** Every step leaves main green and can stop there.
  - **+** New code follows the layers from the first day.
  - **−** The cycle lasts until the list is empty.
- [ ] **B · Reorganise the engine first**
  - **+** Clean from the start.
  - **−** Moves 348 files under several open runs a day.

### D3 · How the types are guaranteed
- [x] **A · JavaScript with JSDoc and `// @ts-check`** · decided by the owner
  - **+** A file opts in alone; 72 of 348 already have. No build, nothing to package.
  - **+** The entry's JSDoc is the contract: no second schema.
  - **−** Verbose casts.
- [ ] **B · Rename to `.ts`**
  - **+** Reads better.
  - **−** Every `require` and the 859 test files change; the packaged app needs a build; modules load about four times slower.
- [ ] **C · Rewrite in Rust**
  - **+** The strongest types.
  - **−** 75.6 thousand lines and their tests written again, for no gain in run time: the engine waits on processes.

> [!TIP]
> **Reason:** the boundaries are what was missing, not a language. With typed entries and contract tests, porting one module later is a local decision.

### D4 · What a run tests
- [x] **A · By module in the run, whole suite at release and at night** · decided by the owner
  - **+** The run pays for what it changed.
  - **−** A cross-module bug may wait for the night.
- [ ] **B · Keep the whole workspaces in the final round**
  - **+** Nothing escapes a run.
  - **−** 243 s per run, 14,486 tests, whatever the change.

## Open questions

**D5. Which modules get their entry first?**
**Recommended:** the leaves (`triggers`, `monitor`, `chat`, `releases`, `security`): few consumers, so the rule is proved cheaply before `workspace` and `run`.
**Decided (owner, 2026-11-29):** as recommended.

**D6. Does a changed contract hash run the consumers' whole tests?**
**Recommended:** yes, one level up only (the direct consumers), as in R5.
**Decided (owner, 2026-11-29):** as recommended.
