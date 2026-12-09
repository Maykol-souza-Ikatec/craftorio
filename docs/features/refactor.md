---
order: 256
---

<!-- section:workflows -->
## Refactor (`workflows/refactor.yaml`)

Code & Build (#355). One refactor, done safely, in any language the workflows support (`language`
picks `unit-test-writer-<language>` and `build-audit-<language>`). The target is an issue of the
project's refactor list (the usual issue inputs) or a free `target` (files or functions) with the
expected improvement in the task. Behaviour is pinned before the structure changes (Kent Beck: never
mix structural and behavioural changes in one commit):

1. **Pin the behaviour** (`pin_behaviour`, the test writer): characterization tests of the target's
   current behaviour, committed first, in their own commit; it also records the target's figures
   before the change (lines, files, complexity where a parser exists for the language).
2. **Green check** (`green_check`, no agent): the orchestrator runs exactly those files on the
   unchanged code (`expect: green`). A pinned test that fails, or a listed file that is not in the
   worktree, goes back to the test writer, never on; after two rounds the `pin_failed` gate asks
   you (one more round, or stop).
3. **Refactor** (`refactor`, the developer): structure only. It may not edit any test
   (`edits_tests: false`) and the pinned tests are locked (`protect_files`): a turn that changes one
   is refused. No behaviour change, no dependency upgrade, no rename of a public interface the issue
   does not name. What the refactor may do to tests depends on its **contract kind** (input
   `contract`, or an issue labelled `refactor:move` / `refactor:change`, #495):
   - **keep** (default): the contract stays the same; no test may change. Pick it for a refactor
     inside a module (extract a function, simplify a branch).
   - **move**: files and modules change place, their exports stay the same. A test file may move or
     be renamed to a path the suite runs, and tests may update their `require` / `import` paths;
     nothing else (no assertion, new or deleted test, `.skip`). Pick it to reorganize folders.
     The path check knows JS/TS imports only (`require(…)`, `import … from`, `import(…)`): in
     another language a changed import line is refused, so a move there only moves test files
     whose content stays the same. The suite then checks the same number of test files and
     tests as at the pinned tests' commit, each moved file still collected (`same_test_files`).
     The pinned tests are written above the contract in `change` (a channel, CLI or screen).
   - **change**: an export, an endpoint or a signature changes shape while the behaviour seen from
     outside stays the same. The issue carries the old → new contract map; the developer still edits
     no test, and after it the test writer migrates the callers' tests (`migrate_tests`). The
     reviewer checks every map entry and that the pinned tests stayed untouched and green.
     `breaking` (#288) stays a separate modifier.
4. **Gates**: the project's rule checks after each commit (`rule_check`, no agent, #50: Feature's rounds and
   gates), the project's full suite (`suite`, no agent; in this repository it includes the
   code-health ratchets) and the build audit (`build`).
5. **Review** (`review`): one question, "same behaviour, simpler structure?", answered from the
   before/after figures of the target (lines, files touched by the change, complexity, or the
   reviewer's reading). A behaviour change goes back to the refactor.

Green: the run lands in the project's way of working (input `mode`, from the project's run defaults,
#130), like Feature and Fix. Local: the branch merges into the local base (`merge: local`, never
pushed). Remote: the branch is pushed, a pull request opened and its CI awaited, then the team merges
it. Fork + PR: the branch goes to your fork and the pull request against the original. The
characterization, the "no test may change" rule and the review are the same in every mode, and the
review's gate (`review_blocked`) stays a human gate: in Remote its Approve opens the pull request. The run's
`summary.json` records the target's `before` and `after` figures with its cost, so a month of refactor
runs can be compared with `run_analysis` (#184).

<!-- section:engine order:151 -->
### From a finding to an issue (#730; the Refactor tab of #357 is gone)

A finding of the Oracle's report becomes an issue from where it is: **Projects › a project › Health**
(and the onboarding's review). There is no separate proposals list and no Product Owner ranking any
more: the finding is the diagnosis and the issue is what gets worked on.

- **Create issue** (`architecture:createIssue`, `packages/engine/fronts/analyser/channels/architecture.js`):
  files the finding in the project's tracker with its text, files and evidence and the `refactor`
  label (created first when missing on GitHub; GitLab creates it on filing), naming the Refactor
  workflow (`runDraft` of `packages/engine/domains/refactor/refactor-issues.js`). The finding then shows
  the issue's link instead of the button; a finding already filed is not filed again. **Create issues**
  files the selected findings the same way.
- **Create issue and prioritize**: the same, then the issue is planned as a roadmap item, enabled, as
  below; the finding shows its stage too.
- **Older proposals** (`<workspace>/refactor/<project>/proposals.json`, made before #730) stay
  readable, listed under the finding they came from, with their issue when they have one. The store,
  the cadence and the success-on-the-map records below keep working for them; nothing new is added to
  the proposals store from the page, and the onboarding sends nothing there on its own.

The rest of this section describes the #357/#435 rules the issue path reuses:

- **Enabled, like any other item** (#132): Create issue and prioritize (the Health tab), Send to
  Refactor and Add to roadmap now plan an item on the Refactor workflow by the Product Owner's
  rules (the earliest stage that shares no file with it, never before an item it conflicts with,
  never in a finished, disabled or release stage), else in a new enabled "Refactor" stage at the
  end; the proposal records its `before` score. A running roadmap reaches it in its turn; a done
  one becomes planned and waits for Start. Each row names its issue and stage ("#432 · stage 117").
  The owner can still disable any stage by hand (#284). Without a synced backlog the send only
  creates the proposal.
- **Stages saved as waiting before #132**: the disabled "Refactor (waiting for your OK)" stage of
  #435 is no longer created. One already saved stays as it is, disabled and last (new items and
  stages go before it); enabling it runs it and drops the suffix from its name.
- **Run now** plans it after the stage in progress, never inside it: at the earliest the stage
  after it, enabled.
- **Dismiss** asks a reason; dismissed proposals stay under the **Dismissed** filter.
- **The cadence** "Add a refactor to the roadmap every X runs" (off by default, X from 3 to 50):
  after every X finished real runs of the project, the top ranked proposal that has an issue and no
  unfinished roadmap item joins the roadmap by those rules. With none ready, nothing is added and the
  tab says "Nothing ready to add: prioritize or file a proposal". The item counts in the budget cap
  like any other, and nothing answers a gate.
- **Success on the map**: when a refactor joins the roadmap its target's quadrant and Danger Zone
  score are kept with the proposal; after its run the row says whether it left the Danger Zone or how
  much its score dropped, and marks a target that did not improve. The header counts the files that
  left the Danger Zone through refactor runs in the last 30 and 90 days.
