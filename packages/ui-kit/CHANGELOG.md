# @craftorio/ui-kit

## 1.11.1

No changes in this release.

## 1.11.0

### Minor Changes

- 3c5ee61: The Refactor workflow has a contract kind (#495): `keep` (default, no test may change), `move` (test files may move to a path the suite runs and update their require/import paths; the suite checks the test file count and the tests run are the same as at the pinned tests' commit) or `change` (the test writer migrates the callers' tests along the issue's old → new contract map after the developer). Set it on the run or label the issue `refactor:move` / `refactor:change`; the run screen shows it.

## 1.10.0

### Minor Changes

- 9129b12: The context limit is a guard rail (#309): bundled workflows pause for context only past 200M tokens read, a value you change in Settings › Execution; the gate says it is the context guard rail, and the Product Owner's size warning and the Night watch's day reference follow the same value.
- 7273887: The Documents editor shows one language (#332): the document opens in your documents language, set once in Settings › General › Language › Documents (by default the interface's), with no EN / PT tabs; the other language follows each accepted change, a line says so only when the translation fell behind, and the English original opens read-only from a discreet "More" menu, with nothing that writes while it is shown.
- d3a7150: The document editor reviews by sections (#325): the document's sections with their review state on the left, one section on the right with previous / next links, the next step as the only filled button in a bottom bar that says why it is off, and the writer's chat in a drawer opened by its button or a selected passage, in English or in pt-BR (#321); every disabled control says what it waits for (#322).
- 0778f30: Human gates in one fixed shape (#438): what happened, the recommended option with its reason, one consequence per option and collapsed details; every bundled gate recommends an option, the supervisor's diagnosis comes in short fields, a shape check runs before a gate opens, and the gate card (run screen and run chat) pre-selects the recommended option instead of the first one, with Stop the run always last.
- 5574ce6: Home (#415): the Overview has a primary "Start workflow" next to its tabs, with or without projects, that opens the Start drawer; each flow stage is a focusable link card with its count, its name and where it goes ("Open Backlog →").
- b1e7618: The Mockups editor puts the canvas first (#343): the screen at its real size scaled to fit (Fit · N%, 100%, 50%, − / +, drag to pan inside the canvas), a floating toolbar (Draw | Interact, device, zoom, Focus) with shortcuts, a slim header with one health pill, a bottom bar with Ask the designer, Versions, Kit, More and one filled next step (Review this screen → Freeze → Prepare issues / Start a development run), a More menu whose disabled entries say why, and Focus mode (F, Esc leaves). The kit gains one line-icon set (`window.Icons`).
- b382495: Mockups can be frozen and linked to a document (#346). "Freeze vN" needs the UI kit; afterwards the issues drawer is offered, never forced: "Freeze without creating issues now" keeps the version frozen and makes the next step "Start a run" or "Prepare the issues for this screen", which stays reachable from More. More › "Link to a document" opens a picker of the project's documents (title, Intent/Spec, stage): a spec lists its screens plus "New screen in this spec" with requirement chips, an intent takes the mockup as a visual reference, and an accepted spec takes the link as a change to review. The linked menu starts with "Linked to: Spec X · screen Y", then "Change the link…" and "Unlink" (with Undo); a newer mockup version marks the link outdated.
- 82545bd: Run queue (#424): the Runs screen shows a Queue section (position, title, issue, why it waits and since when; runs going back to fix their PR go first) and a Waiting section (runs waiting for a merge or a person's answer, with the PR or gate link), and a sidebar indicator ("2 queued · 3 waiting", hidden at zero) opens a panel listing the queue with links to each run or roadmap item; both update live.
- 9ae8eb4: Settings (#412): the menu's entries take one line each (the summary moves to the tooltip), so every section shows without scrolling; a "Search settings" field finds a setting by name and opens its section with it in view, with an empty state when nothing matches; each section's header says changes are saved automatically.

### Patch Changes

- 306dbf5: The Agents and Skills screens can be searched and filtered by origin (All, System, Mine, Workflows) (#409): workflow agents and skills show as tables with named buttons ("Duplicate as mine", "Edit"), less common actions sit in a ⋯ menu, a skill's "Used by" column names the agents that use it and its delete becomes "Move to trash" naming them, and agent metadata (effort, session, web, MCP) reads translated.
- 26baed7: Settings › Execution: the "Allow several workflows at the same time" switch has an accessible name (its row's title), so screen readers and the E2E scenarios find it by name (#428).
- 9793599: A run started from the Start drawer gets the project's settings (#440): Merge automático, run defaults and workflow parameters, as from the roadmap or the CLI; a start that names no project takes the settings of the project whose folder it runs on.
- a248d77: The notification center keeps one item per run, updated with its final state (#417); each item shows its issue's key as the Backlog does (L-1 for a local issue) and where a click leads ("Open run", "Open Roadmap"), and the "Roadmap finished" notice follows the interface language.
- 72ac352: The suite's affected round lists a run's changed files when its base exists only on origin, instead of falling back to the whole suite; the sidebar reads "waiting for merge" (translated) for a run in its PR monitor, and an infrastructure failure seen again after its re-run says no agent was called (#444).
- 4c999df: The Roadmap's live refresh (every 5 s while a run is active) no longer takes the keyboard focus away from a stage's ⋮ button or "Disabled" badge, and the Ship gate's Details open on the release summary again, before the gate's facts (#481).
- a7df270: Settings › Agents & CLIs (#413): when the saved orchestrator is not signed in or not installed, its row warns that real runs will not start, with a Sign in / Install button; a not-installed CLI's disabled orchestrator radio shows its reason ("Not installed") next to it.
- f8274f8: The Start drawer's button is no longer blocked by a run that only waits (#443): with concurrent runs off, a run at a human gate or waiting for its PR merge gives its slot back (#423), so Start stays enabled; a run working still blocks it.

## 1.9.0

### Minor Changes

- 6fad88c: A breaking change is a modifier of any workflow that can carry it (#288): mark an issue "Breaking change" when you create it (or the Product Owner marks it at triage) and the Backlog and roadmap show a breaking badge. The feature, fix, refactor, deps and CI workflows then write migration notes (with deprecations and docs), commit with `!` and a `BREAKING CHANGE:` footer, and always stop at a human gate showing the notes before they merge; the release suggestion becomes major.
- 3f50de3: A CI workflow changes the pipeline and the release process through a pull request proven on the platform (#285): the developer edits the pipeline (or applies a release-flow template: milestone, per merge, train, release candidates + stable), validates it locally and lists the secrets you must add, the pull request's checks run in the PR monitor (red goes back with the job log), and you approve a before/after of the release process before the merge. "Change to release candidates" on the Releases screen starts it, and the project's release flow follows once the pull request is merged.

### Patch Changes

- df1d4e5: Terminals (#275): a live, CLI or resumed-CLI terminal with no session id, and a log terminal with no log path, are refused with a client error naming what is missing instead of building a lookup or a path from `undefined`; the terminal buttons answer an inline message without asking the engine. The test whisper stand-in no longer writes `undefined.txt` in the current folder when a bare `node --test` runs it without arguments.
- 6a100d9: Workflows per issue type (#291): Project Settings › Workflows lists the 11 issue types with their workflow (badged default, adjusted, from the repository or coming soon with the workflow that runs instead), mode and proof, with filters and "Restore defaults"; the project wizard's step 3 shows the same grid pre-filled with the defaults and the analysis's adjustments (with their reason). Each choice is saved as the type's entry in the project's `workflowKinds`, the one the engine runs.

## 1.8.1

No changes in this release.

## 1.8.0

### Patch Changes

- 7c7ffde: Runs: Workflows › Runs is redesigned, its data the engine's new read-only `runs:board` and `runs:board-detail`. At the top: indicators (runs going on and agents working, what waits for you and since when, the last 24 h against the 24 h before, today's spend and its cost per run, the period's average duration and rounds), then "Needs you" (open gates, paused runs, failures nobody resumed). Status chips, workflow, origin (manual, roadmap stage, pipeline, child run) and period filters, Simulated and the search narrow the list. In progress: one lane per workflow with the Roadmap's stations as columns, each run's station pill and estimated progress. Finished: the runs by day in your time zone, with their stations, duration against the workflow's usual time, cost and result (PR merged or open, merged locally, child runs delivered), a parent's child runs under it. A click selects a run (its steps at the right: who worked there, time, cost, rounds, the failed tests) and opens the run's card under it: Resume from step…, Send to supervisor, Open run, its sessions with their terminals, its Artifacts and its Repository. Projects › Project keeps its run list.

## 1.7.0

### Minor Changes

- ba3fdde: Project › Settings is a page of sections (#267): Workflows (the wizard's tiles per kind, the default workflow, the work model and the project's workflows), Workflow parameters (one tab per kind with the inputs the workflow marks `project: true`, each value with its origin and "Reset to default"), Documents, General and Advanced, with one save bar. The project's values are saved in the project record and a run takes them in the order workflow → repository → project → run; its log says which ones it took, and the Start panel opens with them.
- 10aa080: Quality tab (#257): a finding's header shows its file's name with the folder shortened from the left (the full path on hover, `+n` for the other files), and each `path:lines` (and the header's file) opens a shared read-only file view with every range of that file marked, the finding's title, kind and severity beside the code, and a note when the file changed since the analysis or no longer exists. New channel `project:readFile` reads a file inside the project's folder at the analysis's commit.

## 1.6.0

No changes in this release.

## 1.5.0

### Patch Changes

- 3f73ac4: The PRs screen's Preview shows every review thread (resolved ones collapsed, the agents' answers marked with their round), the reviews and the PR's diff, and acts on them (#228): reply to and resolve a thread, comment on a diff line into a review draft kept by the app, publish the draft on GitHub as one review (comment, approve or request changes) or send its comments to the run's agents as a fix round; a refused action says why (a missing permission by name) and nothing is posted twice.
