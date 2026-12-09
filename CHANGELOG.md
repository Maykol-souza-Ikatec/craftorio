---
translation: CHANGELOG.pt-BR.md
---

# Changelog

Every release of the app, newest first. Items link to their SDLC documents; `#123` links to the issue.

## [1.11.1] - 2026-12-09

> A Windows fix: runs whose merge hits a conflict no longer get stuck in the middle of a rebase.

### Fixes
- On Windows, when a run's merge hits a conflict, Craftorio now cleans up the rebase automatically instead of leaving the run stuck halfway through it, just as it already does on Linux (#501). This fixes the problem that made the Windows build of v1.11.0 fail, so that release was never published.

## [1.11.0] - 2026-12-09

> Refactor runs can now move or change tests with a chosen contract kind, the Feature workflow fits Windows again, and releases start from your project's default branch.

### Features
- The Refactor workflow now lets you choose a contract kind (#495). `keep` is the default and no test may change. With `move`, test files may move to a path the suite runs and have their require/import paths updated. The suite then checks that the test file count and the tests run match those at the pinned tests' commit. With `change`, the test writer migrates the callers' tests after the developer, following the issue's old → new contract map. Set the kind on the run or label the issue `refactor:move` or `refactor:change`. The run screen shows it.

### Fixes
- The Feature workflow's develop prompt is shorter again, so it stays within its 36K budget on Windows too, where every agent also gets the UTF-8 reading line (#497). The v1.10.0 Windows build failed on this and that release was not published.
- A release now starts from the project's default branch, not from the branch the latest local run merged into (#500). The Releases screen shows that branch under "Release from" before Run checks. A project that releases from another branch can type it there.

## [1.10.0] - 2026-12-08

> Redesigned Documents and Mockups editors, a run queue, per-project auto-merge, PR review and clearer human gates.

### Features
- Agents and Skills screens can be searched and filtered by origin (All, System, Mine, Workflows) (#409). Workflow agents and skills appear as tables with named buttons ("Duplicate as mine", "Edit") and a ⋯ menu for less common actions. A skill's "Used by" column names the agents that use it, and deleting it becomes "Move to trash", naming them. Agent metadata (effort, session, web, MCP) is now translated.
- Auto-merge per project (#422): turn it on in Project Settings (or `auto_merge` in `.craftorio/project.yaml`) and Craftorio merges a run's PR/MR itself, with the project's merge method, once every required check is green and no review is pending. It never bypasses branch protection, says on the run and the PRs screen why the platform refused, sends a red check back to the CI fix path, and never merges a Fork + PR run.
- Backlog's "New issue" (#403) is now the screen's primary button and opens an issue form instead of the Start workflow drawer: "What needs to be done?", the type (Feature / Fix / Other), "Breaks compatibility", the workflow folded under "How the issue is created", and "Create issue" next to "Create and write another".
- Backlog is easier to read (#404): each row shows the issue's full title once and its state in words (Open, Closed, Archived), "Updated" is a single column header, and the tabs show their counts ("Issues · 4 | Epics · 0"). The Epics tab of a local project explains local epics instead of GitHub's, with one "Organize into epics…" action, and auto-place appears only once an epic exists.
- In the workflow Builder, Save is the primary button and Run stays disabled until the workflow has a name and every step has a task, saying what is missing next to it ("Missing: name and step 1 task") (#408). The Builder's categories, agent sources, folder access, reviewer and effort labels are translated; the saved YAML values do not change.
- The context limit is now a guard rail (#309): bundled workflows pause for context only past 200M tokens read, a value you can change in Settings › Execution. The gate says it is the context guard rail, and the Product Owner's size warning and the Night watch's day reference follow the same value.
- The Documents editor shows one language (#332): a document opens in your documents language, set once in Settings › General › Language › Documents (the interface's by default), with no EN / PT tabs. The other language follows each accepted change, and a line appears only when the translation fell behind. The English original opens read-only from a discreet "More" menu, with nothing that writes while it is shown.
- A Documents card opens its document instead of running the next step from the list (#369). An accepted plan's card reads "Open the plan" and opens it with its sign-off (issues, epic, roadmap stage) up front, and "Create the issues" files them in the language, epic and stage chosen there. An accepted intent reads "Open the intent", a signed-off spec "Open the spec", and a draft at its edit gate "Open and edit". The card's line says what comes next ("Next: create the issues and put them on the roadmap").
- The document editor reviews the writer's changes one at a time in the section pane (#326): each change is named after its request, with before and after as plain text and only the changed words marked, and the actions Looks good / Undo / Ask for an adjustment. Remaining changes are counted per section and in the next-step bar, with a discreet link to the git-like view. A change that only records a chosen option enters already reviewed.
- Documents editor: each open decision shows as an option card ("Recommended" marked, "Other" with free text) (#327). Focus moves to the next unanswered decision, one control accepts every recommendation, and "Record N decisions" sends all answers to the writer in one pass. The commit that records them enters the change review as reviewed, and the document lint accepts an answered decision (`**Chosen:**` / `**Escolhido:**`). `run:request-edit` takes the `decisions`, and write-doc's edit step renders them with its `decisions_prompt`.
- The document editor's decision cards follow frame C2 (#374): one card at a time with a "next" control, each option by its short label (full text on hover), and a section list with one "D1 · to decide" row per open decision plus a collapsed "Decided · N" group. "Accept the recommendation" is the filled next step, and "Record N decisions" counts the answered ones so a partial set can be recorded. Progress reads "Recording… · usually takes ~1 min" and then "N decisions recorded in a single pass", and the chosen-option change card's request is in the interface language.
- The document editor reviews by sections (#325): sections with their review state on the left, one section on the right with previous / next links, and a bottom bar whose next step is the only filled button and says why it is off. The writer's chat sits in a drawer opened by its button or a selected passage, in English or pt-BR (#321). Every disabled control says what it waits for (#322).
- Importing a project now keeps its documents local by default (#475): the wizard's documents question opens with **Local only** picked, so Craftorio never commits intents, specs and plans into an imported repository unless you choose it. Each answer says what it commits where. A project Craftorio creates still defaults to **This repository**, existing projects keep their location, and Project Settings › Documents can still move them at any time.
- The Documents editor opens an item's Maintain stage (maintain.md) on Whole document, so its Incidents table is in view without stepping past the introduction (#406).
- The document editor shows the reviewer's verdict as a score coloured by quality with a verdict in words (#329). Open notes are listed apart and pinned to their sections (each section counts its notes, old notes sit under General), with Apply, Edit and Discard (with Undo). The next note action or the sign-off is the next-step bar's only filled button, and the sign-off panel over the document is gone for intents, specs and plans.
- The document editor's writer drawer asks from a selected passage ("Apply now" or "Queue") and shows each queued request with its section and passage so it can be edited or removed before sending. It closes with × at its top right or with Esc. While a write-doc run works, it shows the run's moment (first draft, applying requests, reviewer reading, merging, filing issues) with elapsed time and the usual duration from past runs (#328, closes #320).
- The Documents screen is redesigned (#319): one centred column with the New item composer on top (the idea, a suggested title, where to start, the estimate, the writer's progress and the ready draft), then one card per item with its title, a state badge, the five-stage track and the actions of its state. Filters show their counts (Needs you, In progress, Shipped, Stopped).
- Human gates now share one fixed shape (#438): what happened, the recommended option with its reason, one consequence per option, and collapsed details. Every bundled gate recommends an option, the supervisor's diagnosis comes in short fields, and a shape check runs before a gate opens. The gate card (run screen and run chat) pre-selects the recommended option instead of the first one, with Stop the run always last.
- Home (#415): the Overview has a primary "Start workflow" next to its tabs, with or without projects, that opens the Start drawer. Each flow stage is a focusable link card with its count, its name and where it goes ("Open Backlog →").
- A new intent can start with a short interview (#333): the New item composer offers "Start with an interview" (recommended, preselected) or "Write directly". The writer first restates the idea ("I understood it like this") until you confirm, rewriting it whole after each adjustment, then asks 4 to 6 questions, one per card, with a recommended option, "Other", back and skip. Each answer enters the draft at once, and "Done, go ahead and write" (available any time) writes the draft, turning every skipped question into an open decision with the writer's recommendation.
- Issue dependency links (#381): issues carry `## Depends on` / `## Blocks` (GitHub's native "blocked by" or GitLab's blocking links when the API answers), and the Backlog shows "depends on #n · blocks #m". The roadmap fills `dependsOn` from them and holds an item that depends on, or shares expected files with, a running one ("waits for #413: same file settings.js"). Run prompts and the Product Owner get a short dependency map.
- The Mockups editor puts the canvas first (#343): the screen at its real size scaled to fit (Fit · N%, 100%, 50%, − / +, drag to pan), a floating toolbar (Draw | Interact, device, zoom, Focus) with shortcuts, a slim header with one health pill, and a bottom bar with Ask the designer, Versions, Kit, More and one filled next step (Review this screen → Freeze → Prepare issues / Start a development run). The More menu's disabled entries say why, and Focus mode (F, Esc leaves) is new. The kit gains one line-icon set (`window.Icons`).
- The Mockups designer is now a bottom drawer (#344), closed by default and opened by Ask the designer or by the floating selection bar (Ask the designer, Link to a screen, Promote to the kit). While it draws, it says "Drawing vN · elapsed · usually takes ~usual", the canvas keeps the previous version with a "vN on its way" chip, and new requests wait in a queue sent together afterwards. A failed turn says what failed, shows "vN failed · vN-1 kept" and offers Try again as the next step. Versions and variants live in a bottom strip, with Compare as a mode of it, and the chat cost (per turn and total) sits in the drawer.
- Mockups can be frozen and linked to a document (#346). "Freeze vN" needs the UI kit; afterwards the issues drawer is offered, never forced: "Freeze without creating issues now" keeps the version frozen and makes the next step "Start a run" or "Prepare the issues for this screen", which stays reachable from More. More › "Link to a document" opens a picker of the project's documents (title, Intent/Spec, stage): a spec lists its screens plus "New screen in this spec" with requirement chips, an intent takes the mockup as a visual reference, and an accepted spec takes the link as a change to review. The linked menu starts with "Linked to: Spec X · screen Y", then "Change the link…" and "Unlink" (with Undo), and a newer mockup version marks the link outdated.
- The UI kit inside the Mockups screen (#345): a project without a kit opens on "Build the project's UI kit", showing the build's moments (reading the code, building the components, checking lint and axe), elapsed time and the usual duration, plus a secondary "Draw a draft without a kit". A draft without a kit shows "Draft · no kit" and never offers Freeze ("build the UI kit before freezing"). The Kit drawer lists the kit components the mockup uses and the new ones with "Promote to kit", shows the kit's health (lint, axe, Storybook, unknown when not measured), and outlines a component's uses on the canvas. The engine pushes `mockups:kit-progress` and records the kit's checks.
- Night watch shows its end time before it is turned on (#411): with the watch off, a status block has the "On until" field (prefilled with the default end), an "In 8 h" shortcut and "Turn the night watch on" as the primary action. The end time must still be in the future. Permission descriptions and their Undo now wrap in full instead of being cut with "…".
- The notification center keeps one item per run, updated with its final state (#417). Each item shows its issue's key as the Backlog does (L-1 for a local issue) and where a click leads ("Open run", "Open Roadmap"), and the "Roadmap finished" notice follows the interface language.
- A plan's sign-off now finishes the job (#331): before the click it lists the issues it will create (title, labels, the language chosen right there), the epic they go under (an existing epic of the item first, otherwise a new one) and the roadmap stage (a new stage, the next open stage, or not on the roadmap now). After the issues are filed they are linked as sub-issues of the epic and placed on the roadmap, and the done state shows their numbers, the epic link, the stage and "Open the Roadmap", with "Try again" when placement fails.
- The plan sign-off follows frame C5b (#376): the issues' preview takes the document's place under "When you accept, these issues will be created", with the review's score band and each row's repository and whether it will be created (or why not). Português comes first for a pt-BR interface, and a "Creating the issues…" progress state follows the accept. There is one accept only (the old epic / Build cards are gone), the roadmap stage follows the plan's recommendation (one execution and one PR for all by default, one execution per issue only when the plan asks for separate PRs), and skipped intent and spec show as skipped in the editor's stepper.
- PR review (#421): with `pr_review` on in `.craftorio/project.yaml`, Craftorio reviews each new head commit of a pull request a person opened, using its code reviewer (and the UI Reviewer against the linked issue's frames when screens changed). It posts the score and line notes on the PR (a GitLab MR discussion), approves or requests changes per the project's threshold, never merges, and shows the review's status, score and cost against its budget on the PRs screen.
- Repository content language (#420): `language: <BCP-47>` in `.craftorio/project.yaml` sets the language Craftorio writes into the repository (issues, PR/MR texts, commit messages, branch names, the documents' English source), whatever the person's interface language. The project page says it and why, and the plan sign-off locks the issues' language to it.
- The Roadmap header reads clearly (#405): its numbers are Planned (what is left), Done, Forecast ("No planned items" when nothing is left) and Spent, always with their unit. "Ask the Product Owner for a proposal" opens a drawer whose field has a visible label. With no stage, the primary action is "Plan Backlog issues" and the Backlog's "New issue…" no longer shows there.
- Run queue (#424): the Runs screen shows a Queue section (position, title, issue, why it waits and since when; runs going back to fix their PR go first) and a Waiting section (runs waiting for a merge or a person's answer, with the PR or gate link). A sidebar indicator ("2 queued · 3 waiting", hidden at zero) opens a panel listing the queue with links to each run or roadmap item. Both update live.
- Run screen: one tab row (Summary · Artifacts · Sessions · Events · Chat · 3D; a run still opens on Artifacts) and a breadcrumb "Runs › workflow · #issue (or short run id) › run title" back to the Runs list. Events is now a table: time, translated type with its code, step and a one-line summary, "View JSON" per row, chips by type (Steps, Sessions, Logs, Actions), a search and "showing N of M". The "Saved to issue" date follows the interface language (#407).
- Settings (#412): menu entries take one line each (the summary moves to the tooltip), so every section shows without scrolling. A "Search settings" field finds a setting by name and opens its section with it in view, with an empty state when nothing matches, and each section's header says changes are saved automatically.
- Settings › Agents & CLIs (#413): when the saved orchestrator is not signed in or not installed, its row warns that real runs will not start, with a Sign in / Install button. A not-installed CLI's disabled orchestrator radio shows its reason ("Not installed") next to it.
- Runs and Artifacts: in Simulation mode, simulated runs are listed (and counted in the Runs summary) by default; with Simulation mode off they stay hidden. When hidden, Runs shows "N simulated runs hidden · Show" under its toolbar, and Artifacts' "Show N more" is translated (#406).
- A run that only waits (for its pull request's merge or for a person at a gate) gives its run slot back, so another run can start in its place (#423). A red check, a merge conflict or a review fix puts it back in the queue for a free slot. The roadmap's next stage no longer waits for merges, except items that depend on one, and the Roadmap and the run screen show slots in use vs runs waiting.
- A write-doc draft now comes out already reviewed (#366): the reviewer runs right after the writer, and the editor opens on the draft with the score and notes pinned to sections. The edit gate offers the sign-off directly, or Review again (secondary) once the text changed after the review, whose verdict then says it was given before your changes. The gate reads in the interface language and the New item estimate includes the review.
- Oracle: a labelled question field, and run events written as sentences with issue links (#416).

### Fixes
- Auto-merge really merges (#439): a run started with the project's Merge automático on (feature, fix, refactor…) now merges its green PR itself, whatever inputs its workflow declares, and keeps the setting when resumed or recovered. The PRs screen says "merging" only while a live run with auto-merge on waits on the PR; otherwise it shows the real state (waiting for checks, refused, off for this run, no run merging it).
- After the developer pushes a CI fix, the run waits for the new commit's checks without calling an agent (no CI pusher or supervisor session while a job still runs), and the PR card and the PRs screen say how many checks still run next to a failed one (#447).
- A new workspace runs several workflows at once, up to what the machine supports (#356), so a mockup can be made while the spec is written. When the limit refuses a run, the message says which run is in the way, in your language on the Mockups screen, with a link to Settings › Execution.
- Settings › Execution: the "Allow several workflows at the same time" switch now has an accessible name (its row's title), so screen readers and E2E scenarios find it by name (#428).
- The desktop app no longer crashes with an "EPIPE: broken pipe" error dialog when the terminal or redirected output it was started from goes away (#355); its console writes are dropped and the app keeps running.
- The document editor's change review follows frame C1 (#362): before and after in the language shown (the pt-BR text with PT open), the answers in view with the change, and Enter = Looks good. The counter keeps its position and counts read in words ("1 change to review"). The review is the filled next step, with Send to review disabled until no change is left, the view tabs are One at a time / Whole document / Compare versions, and the changes by request moved from under the sections to the git view.
- Starting a document on the Documents screen opens it (#364): after Write the intent (or the spec, or the plan), the new item's editor opens at once, where the writer's draft arrives. A "Create another" checkbox next to the start button keeps you on the list with the New item box open and empty (the start kept) for the next item, and stays checked for the rest of the session.
- The Documents editor names an item's stages like the list's track (#352): editing the intent highlights Intent, and the stepper and the section header read Intent, Spec, Plan, Build, Shipped and Maintain, in English and in Português (Brasil).
- Documents is now a regular screen (#351): a fresh install lists it under Plan & Design without Developer mode and without the LAB badge. Inbox, Discovery, Findings and Errors stay lab screens.
- A run started from the Start drawer now gets the project's settings (#440): Merge automático, run defaults and workflow parameters, as from the roadmap or the CLI. A start that names no project takes the settings of the project whose folder it runs on.
- The Mockups editor's floating toolbar follows the approved design (#360): labelled Draw | Interact and Desktop | Tablet | Phone segments, one zoom group "− Fit · N% +" whose value opens Fit, 100% and 50%, and Focus with its label.
- The suite's affected round now lists a run's changed files when its base exists only on origin, instead of falling back to the whole suite. The sidebar reads "waiting for merge" (translated) for a run in its PR monitor, and an infrastructure failure seen again after its re-run says no agent was called (#444).
- A release of a project without products follows the repository's own tag convention (#314): where tags are v0.1.0, v0.2.0, a release named 0.3.0 (or v0.3.0) is tagged v0.3.0; where they are 1.4.0, 1.5.0 it is tagged 1.6.0; with no tags yet, the name is used as typed. The new release form shows "Tag: v0.3.0" as you type, and the Ship gate says which tag Ship creates.
- PRs screen (#317): on a pull request your own account opened, Approve and Request changes are disabled with a line saying why and a Merge link next to it. A review GitHub refuses now shows a plain sentence in the app's language instead of raw JSON, with that answer behind Details.
- The Roadmap's live refresh (every 5 s while a run is active) no longer takes keyboard focus away from a stage's ⋮ button or "Disabled" badge, and the Ship gate's Details open on the release summary again, before the gate's facts (#481).
- Project Settings › Workflows (#433): the Mode tiles of the "Workflow per issue type" table no longer overlap each other or spill their labels over the next tile and "What proves it". They sit at most two a row (feat's four as a 2×2 grid) and stack one a row in a narrow cell instead of shrinking.
- The Start drawer's button is no longer blocked by a run that only waits (#443): with concurrent runs off, a run at a human gate or waiting for its PR merge gives its slot back (#423), so Start stays enabled. A run that is working still blocks it.
- Documents: a new item's suggested title sums the idea up in a few words (no "I want to…" opening, never ending on a preposition), and its card shows the title you accepted from the moment the item is created, not the folder's name (#363).
- Usage reads plainly (#410): in Tokens mode the cards say "Tokens this month / today" instead of a cost label, and in dollars mode the amount follows the interface language. Every input of the price table has a label and translated columns, and a signed-out GitHub CLI reads "Unavailable: GitHub CLI is not signed in" with a link to Settings › Agents & CLIs (gh's own message on demand).
- The new-project wizard's step 3 follows the way of working the repository declares in `.craftorio/project.yaml` (`kinds.feature` / `kinds.fix` `mode`) before the one guessed from git history, says "from .craftorio/project.yaml" beside it, and shows the manifest's errors when they void it (#315). A repository you can't push to still keeps your fork choice.
- The Feature cards of the new-project wizard's step 3 and of the project's Workflows settings say what the run does: "tests first" (the acceptance tests from the issue before the code) and "code first", with "· with E2E" only when the project has an E2E suite. A project without one gets one Fix card per mode instead of an "…, then E2E" card that runs the same, and its reason line says code first writes the acceptance tests after the code (#316). Saved projects and runs keep their variants.

## [1.9.0] - 2026-12-06

> Issues now carry a type and a breaking-change flag, each type runs its own workflow, Craftorio understands how your project releases, and documents can live in a separate or local-only repository.

### Added
- Mark any issue as a "Breaking change" (#288): when you create it, or when the Product Owner flags it at triage. The Backlog and roadmap show a breaking badge. The feature, fix, refactor, deps and CI workflows then write migration notes (with deprecations and docs), commit with `!` and a `BREAKING CHANGE:` footer, and always stop at a human gate that shows the notes before merging. The release suggestion becomes a major version.
- A new CI workflow changes your pipeline and release process through a pull request that is proven on the platform (#285). The developer edits the pipeline (or applies a release-flow template: milestone, per merge, train, release candidates + stable), validates it locally and lists the secrets you need to add. The pull request's checks run in the PR monitor, and red results go back with the job log. You approve a before/after of the release process before the merge. "Change to release candidates" on the Releases screen starts it, and the project's release flow updates once the pull request is merged.
- Documents can now live only on this machine (#304). Project Settings › Documents and the project wizard offer **Local only**: a git folder in the workspace that is never pushed. The wizard asks where the documents live (this repository, another repository or local only) when you create or import a project. sdlc-release writes `deploy.md` in the documents' location, and moves an initiative to `stage: released` with its version once the release holds its last issue. It pushes the documents repository when the project's documents push is on. Craftorio does not create a new documents repository yet: that choice is refused, with what to do instead.
- Issues carry their intent (#277). A `type:<t>` label (feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert) is picked in New issue (with a suggestion from the title), proposed with its reason by the Product Owner at triage (you confirm or change it on the draft before Create), and picked on an Inbox card (its issues are filed with it). It is created on GitHub when missing as the issue is filed, and read from the legacy `bug` / `enhancement` labels and GitHub's native issue type. It shows as a chip on Backlog rows, roadmap items and the issue's detail.
- Each issue type runs its default workflow (#278). The map covers the 11 types (docs → write-doc, build → deps, test, perf, ci, revert…), taken from the project's choice, then `kinds` in `.craftorio/project.yaml`, then the bundled default. If a type's workflow is not installed, the issue runs Feature (Fix for revert) and its roadmap item says so. Project Settings lists every type with its workflow, and you can edit it. Projects without type labels behave as before.
- Craftorio reads how an imported project releases (#286): its tags, CI release jobs, changesets, semantic-release or release-please, changelog and checksums. The import sets the project's release flow from what it finds, and the wizard's analysis step shows the process found (still editable). The Releases screen's "Release process" card lists gaps and risks (no tag-triggered build, no changelog, versions out of sync, release candidates published as latest), each with Apply, which files the suggested change as a ci issue. Nothing changes until you apply, and it works offline from the files.
- Choose a workflow per issue type (#291). Project Settings › Workflows lists the 11 issue types with their workflow (badged default, adjusted, from the repository, or coming soon with the workflow that runs instead), mode and proof, with filters and "Restore defaults". Step 3 of the project wizard shows the same grid, pre-filled with the defaults and the analysis's adjustments (with their reason). Each choice is saved as the type's entry in the project's `workflowKinds`, which is what the engine runs.
- The Workflows screen groups workflows by intent (#289). Code & Build comes first, with one card per issue type (its workflow, what it proves, steps, mode, Default / Adjusted), the filters All / Adjusted / Not installed and an "Import a workflow" card. Ship & Maintain follows (release, security, test backfill, sync fork), then Planning & Design beside Monitor & Improve. The AI Arena stays in the sidebar only.

### Changed
- The perf workflow measures before and after, and gates on the target (#281).
- The build/deps workflow updates a dependency or tool and proves it on every platform (#284).
- The revert workflow undoes a merged change, proves the regression is gone and reopens the issue (#287).
- Runs record their work in the project's documents repository, and a project setting lets the app push it (#290).
- Documents in a separate repository (phase 4): `docs/work` and the old portal are removed from the product repository (#305).
- The documents' location is stored in `.craftorio/project.yaml`, and the Documents screen offers to add a missing documents repository (#308).

### Fixed
- The Product Owner's recommendation names Test backfill by its own title again, instead of "Test, backfill" (a variant of the bundled Test workflow) (#286).
- Releases now read the intent (#280). The suggested version comes from the issues' types and the commits' prefixes since the last release (breaking → major, feat → minor, fix/perf → patch, others no bump), and the reason names the issues that decided it. Changesets still win, with a mismatch pointed out. Release notes group by type (Breaking changes, Features, Fixes, Performance, Other) in en and pt-BR, so work merged without a changeset still reaches them.
- Terminals (#275): a live, CLI or resumed-CLI terminal with no session id, and a log terminal with no log path, are now refused with an error naming what is missing, instead of building a lookup or a path from `undefined`. The terminal buttons show an inline message without asking the engine. The test whisper stand-in no longer writes `undefined.txt` in the current folder when a bare `node --test` runs it without arguments.

## [1.8.1] - 2026-12-04

> The Releases screen now warns you when your local main is behind origin, so you don't run release checks on outdated code.

### Fixed
- Releases (#270): the screen now checks origin automatically (at most every 5 minutes). If your local main is behind, "Ready to ship?" tells you and keeps Run checks disabled until you update it.

## [1.8.0] - 2026-12-04

> A redesigned Runs screen with a live board of what's running, what needs you and what finished, plus a Releases screen that now follows the release run.

### Added
- Runs: Workflows › Runs has been redesigned. At the top, indicators show the runs going on and the agents working, what is waiting for you and since when, the last 24 hours against the 24 hours before, today's spend and its cost per run, and the period's average duration and rounds. Below them, "Needs you" lists open gates, paused runs and failures nobody resumed. Status chips, workflow, origin (manual, roadmap stage, pipeline, child run) and period filters, Simulated and the search narrow the list. In progress shows one lane per workflow, with the Roadmap's stations as columns, each run's station pill and its estimated progress. Finished groups the runs by day in your time zone, with their stations, duration against the workflow's usual time, cost and result (PR merged or open, merged locally, child runs delivered). A parent's child runs appear under it. Click a run to see its steps on the right (who worked there, time, cost, rounds and the failed tests). Its card opens under it, with Resume from step…, Send to supervisor, Open run, its sessions with their terminals, its Artifacts and its Repository. Projects › Project keeps its run list.

### Fixed
- Releases (#270): when there is no commit since the last release's tag and no issue, the screen now says "Nothing to release since vX". Its Run checks and Regenerate buttons are turned off, and the screen says why.
- Releases (#270): the steps bar now follows the release run. It shows Checks while the run is going, Ship at its Ship gate, and a link to the run on the current step. "Ready to ship?" follows the run too: it lists the suites one by one with their counts and shows the notes the run wrote. It turns green at the Ship gate. `releases:list` now reports which gate the run is waiting at (`gate`) and where its notes and suites stand (`steps`).

## [1.7.0] - 2026-12-04

> A redesigned Releases screen, a Project Settings page organized in sections, and read-only file views in the Quality and Security tabs.

### Added
- Documents editor (#263): the toolbar now highlights one primary action that fits the document's state. You can accept a draft or proposed document from the screen when no run is writing it (Accept intent / Sign off spec / Accept plan). It asks for confirmation and makes one local commit, and nothing is pushed. While a run is editing, the action is Send to review. At the run's approval it is the sign-off's Accept. An accepted document offers the next stage (Write the spec / Write the plan / Create the issues). A disabled action explains why in its tooltip, and the last stage says it is the last. Opening a draft intent no longer starts its writer.
- Project › Settings is now a page of sections (#267): Workflows (the wizard's tiles per kind, the default workflow, the work model and the project's workflows), Workflow parameters (one tab per kind, with the inputs the workflow marks `project: true`, each showing its origin and "Reset to default"), Documents, General and Advanced, with a single save bar. The project's values are saved in the project record. A run takes values in the order workflow → repository → project → run, its log says which ones it used, and the Start panel opens with them.
- Quality tab (#257): a finding's header shows its file name with the folder shortened from the left (the full path on hover, `+n` for other files). Each `path:lines`, and the header's file, opens a shared read-only file view. The view marks every range of that file and shows the finding's title, kind and severity beside the code. It adds a note when the file changed since the analysis or no longer exists. The new channel `project:readFile` reads a file inside the project's folder at the analysis's commit.
- Releases (#270): the Releases screen is redesigned, and its data comes from the engine's new `releases:overview`. At the top are indicators (time since the last release, what waits for the next ship, its cost, the last release's tests, the time between releases) and the steps of a release in the project's release flow. The next release follows that flow: the roadmap's release and its progress, every merge, release train, or RC → stable. The version comes from the roadmap's name or the issues' labels, and "Why vX?" names the issues that decided it. The last releases and "Suggest version" sit above it. Issues show kind, area, weight and run cost. The notes have Preview / Edit / Regenerate, and Regenerate asks first if you edited them. "Ready to ship?" sits beside "Run the release checks". Release candidates show in every flow, each with Hold and Promote to stable. Shipped releases form a timeline with kinds, areas, tests and buttons for their issues, notes, run summary and map. A release from another product says which one. A compare page takes any two releases, or a release and the next. Developer mode alone keeps the flow switcher and a mock to preview every flow. Anything the engine does not keep yet (the train's schedule, #269; a release per merge) says so.
- A release block created from a release run with no entry (failed or held) can now be removed from the roadmap (#253). Its ⋮ menu offers "Remove from the roadmap". `roadmap:remove-release` also takes a `version` (`removeRoadmapRelease(projectId, releaseId, version)`), hides that version (`removedReleases`) and records the edit for Undo. It refuses while the run is going or when the Roadmap draws no such release. Any new release run of that version (started or resumed) shows it again.
- Security tab (#256): a code or secret finding's `file:line` opens the file read-only in the tab. Its lines are marked (Semgrep, Trivy and SARIF ranges), every finding of the file is listed and the clicked one is focused. A missing file says so, and a secret's value stays masked. "Show on the map" still opens the Code tab's City. The new channel `projects:read-file` reads a file inside the project's folder only.

### Changed
- Security tab: a package lists its first findings with 'Ver mais', and code findings always show their file (#255).
- Documents editor: the stage steps keep a fixed size, and the current one no longer expands (#261).

### Fixed
- Documents editor (#264): the folder under the title and the Product Owner's "Create the epic and one issue per phase" request now name the documents' real folder (`intents/<item>/` when the project keeps them in another repository, #259). A status no longer shows its front matter's inline comment (`proposed # note` reads `proposed`) in the editor, the list or the Intents tab.
- Mockups editor, Interact mode: a screen now behaves as a page inside itself. An in-page link (#id), a label, a radio, a checkbox or a <summary> keeps its own click, so CSS-only tabs and sections work. A link to another screen still follows its flow, and a link elsewhere stays blocked.

## [1.6.0] - 2026-12-03

> Projects can now keep their SDLC documents in a separate documents repository.

### Added
- A project can now keep its documents in another project's repository (#259). In Settings › "Documents live in", choose the documents repository and its folder (e.g. `craftorio-docs`, `intents`). The Documents screen then lists, edits and accepts documents there. write-doc runs work in that repository and merge into its default branch, without pushing it. The writer and the reviewer still read your project, and the issues from the plan are still filed in the project's repository. If you don't set this up, nothing changes: documents stay in `docs/work` in the project's own repository.

## [1.5.0] - 2026-12-03

> The PRs screen now works like GitHub on GitHub and GitLab, with reviews, checks and fix runs. Releases write their own notes, and mockups, security and roadmap get many improvements.

### Added
- A development run's E2E step now runs the smoke set, the issue's scenarios and the suites of the screens it changed (#218). `@slow` and `@webgl` scenarios are skipped by default, and the release runs every lane.
- The E2E test writer now extends a screen's existing scenarios instead of creating a feature file per issue, and adds a new scenario only for a new path (#219). Each suite has a budget of scenarios and steps that `npm run check` enforces.
- The PRs screen now works on GitLab projects (#230). It covers merge requests by state with counts, and the detail with its run, timeline, changes, commits and discussions. You can reply, resolve, comment and approve, publish a review draft, and merge or close. The MR's pipeline jobs appear as its checks, with failed-job logs, Rerun and "Open a fix run". Where GitLab has no equivalent, such as "request changes", the screen says so instead of faking it.
- Mockups: you can choose the designer's provider and model (#194). The default is Claude + Fable 5.2, Grok Build is available, the choice is recorded on the screen, and the estimate prices the chosen model.
- Mockups now work with a remote engine (#195). The Kit samples and the editor canvas load in a browser and in the desktop app attached to a remote engine. The desktop app opens its own editor window on the engine, and a browser opens the editor inside the page.
- The PRs screen shows a pull request's checks (#229). Each check has its status, duration and a link to the platform, and a failed check shows its last log lines. You can use Rerun or, on an open pull request no run opened, "Open a fix run" (never merged by itself, and refused on a fork's pull request).
- The PRs screen shows any pull request's detail from the platform (#226). It covers the description, labels and reviewers, the run that opened it with its gates and fix rounds, and one timeline of the run's and the PR's events. It also says why a PR that cannot be read is not shown.
- The PRs screen shows a pull request's Files changed and Commits (#227). Each file has its status, +/- and a diff with line numbers, and commits show author, age and CI. There is a "Since my review" toggle and "viewed" marks kept per PR and file.
- The PRs screen shows every review thread, the reviews and the PR's diff, and lets you act on them (#228). You can reply to and resolve threads, and comment on diff lines into a review draft. You can publish the draft on GitHub as one review (comment, approve or request changes) or send its comments to the run's agents as a fix round. A refused action says why, and nothing is posted twice.
- The PRs screen lists open, merged and closed pull requests from the platform (#225). It has counts per state, filters (author, from a run, CI, review, search) and paging, and it shows the platform's rate limit errors.
- The PRs screen is now the GitHub-like experience for everyone (#231): no Preview tab and no sample data. The selected PR offers Merge, Merge ignoring protection and Close, and a run's PR card has "Open in PRs".
- A release run now writes its release notes (#224). After the version, a `## [x.y.z] - date` section (Added / Changed / Fixed) goes to the product's changelogs, built from the changesets and the issues merged since the last tag, and the Ship gate shows it.

### Changed
- In simulation, a project with no remote now reaches a first local issue (#38).
- Costs are shown in tokens by default, with a setting to show dollars instead (#143).
- A run's context limit now follows its issue's complexity instead of a fixed 40M (#147).
- Security tab, phase 2: adds Semgrep, Trivy, zizmor and Electronegativity (#155).
- "Create issue and prioritize" now goes through the Product Owner, who groups and places the prioritized issues (#161).
- Runs now guard new dependencies: no install scripts by default, packages checked for malicious or suspicious content, and a gate for a new direct dependency (#166).
- Roadmap row: a station the run skips or that does not apply now looks unfinished, and its hover card no longer says so (#168).
- A work item's folder now starts with its creation date (YYYY-MM-DD-name), and existing ones are renamed (#182).
- In a repository with no CI on pull requests, Remote runs no longer wait 10 minutes for checks that never come (#184).
- A Security run's findings list is collapsed on the roadmap row, with Show more (#187).
- Mockups show a large loader while the kit's components are mapped, instead of "Kit ready" (#189).
- A new mockup shows a loader until the designer's first version, instead of a placeholder (#192).
- Security tab: one-click install of OSV-Scanner and gitleaks on Linux, from the verified release binary (#196).
- You can sync a fork with the original from the Projects screen, using a workflow that merges upstream and lets the developer resolve conflicts (#197).
- Clone and fork remotes now use SSH first and HTTPS only when SSH fails, and projects whose origin cannot push are repaired (#198).
- Sidebar run list: a retried item shows as one card with its attempt, not two identical runs (#199).
- Rust runs now reuse compilation, with a shared Cargo target (or sccache) per project and affected crates tested first (#200).
- The app offers to install lizard when the quality facts leave code files unmeasured, with one-click install (and Python if missing) (#202).
- The code reviewer now includes a security review, with our own skill mixing OWASP, STRIDE and false-positive filtering, and only critical findings block (#203).
- The run chat no longer flickers while a run is live (#206).
- Local issues no longer collide with later platform numbers, so the roadmap no longer resolves a GitHub issue to a private local one (#207).
- A Security run whose finding is already fixed on main no longer waits forever for a pull request that cannot exist (#208).
- The roadmap no longer shows round 3 for a run in its second round (#209).
- A release block on the roadmap now has a ⋮ menu with Remove from the roadmap, like the stages (#210).
- Roadmap station pill: the track line no longer draws over "Esperando você" (#213).
- Night watch menu item: the badge's moon and count now stack on two lines (#214).
- Developer mode is now Simulation mode, and a new Developer mode shows the lab screens (#215).
- E2E feature files now live in a folder per screen suite, tagged @screen-<name> (#217).
- The scenarios of the 19 smaller E2E suites are merged into journeys per screen (#220).
- The five large E2E suites are merged into journeys in sub-suites (#221).
- A new exploratory E2E suite walks the onboarding paths, at release only (#222).
- The E2E suite was measured again after the merges, with none left in quarantine (#223).
- UI changes with no visible effect now skip the screens return (#237).

### Fixed
- Backlog: "Show on the map" in an issue's ⋯ menu now closes the menu, so it no longer stays open over the next issue's row once the city modal closes.
- Develop's request budget now follows the issue's complexity (#236). In tests-first workflows, develop's first visit gets 60 model requests at complexity 3 and above (unknown counts as 3) and 40 below 3, and fix rounds keep 40.

## [1.4.0] - 2026-11-29

> A Security tab with its own workflow, a Product Owner that reorganizes the roadmap, and installs from source that follow the releases. The app's number jumps to the engine's (1.4.0); from here each keeps its own.

### Added
- **Security tab** on the Project screen: npm audit, OSV-Scanner, gitleaks on the whole history and the platform's alerts as one list of findings, deduplicated, with their state (new, known, fixed, risk accepted) (#154).
- **Fix packages**: the tab groups findings by rule (the compatible upgrades together, each major upgrade alone, code findings by area, each secret alone, malicious packages first); a package becomes one issue and one run (#170).
- **Security workflow**: fixes a package and proves it with the same tools; a major upgrade is tried on its own branch and shown at a gate, and once taken it is not asked again; a leaked secret is removed and its rotation and history rewrite stop at gates (#159, #167).
- **The Product Owner reorganizes the planned roadmap**: merges, moves and reorders planned items, with before and after and Undo (#160).
- **A new release is announced** to an install on the `stable` branch, with "Update now" (#171).

### Changed
- **Install from source clones the `stable` branch**, which follows the latest release; `main` is the work in progress.
- A security finding of a public repository is filed privately, and its runs write neutral commit messages (#158).
- The Security tab updates main before a scan, and a tool behind the remote reads as stale (#169).
- The Product Owner sizes an unlabeled issue by its own estimate, labels it, and its warnings never block (#162).
- Runs pause at 60M tokens of context by default, not 40M.
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- The Security workflow reads in the interface language (#165).
- Tests that failed only on the CI runners (Linux, macOS and Windows).

## [1.2.0] - 2026-11-29

> Redesigned Run, Home, Project and PR screens, a live terminal for a new project's analysis, a project's own workflows as its defaults, and the problems found testing on macOS.

### Added
- **The wizard's analysis shows a live terminal** of what it runs, with each phase's time and cost (#140).
- **A project whose repository has its own workflows uses them**; the wizard asks the app's choice only when it has none (#142).
- The Roadmap stage's menu opens the stage's run from its first entry, and a disabled stage turns on from its badge (#136, #131).
- Architecture's Refresh pulls main first, and a refactor finding's run re-analyzes when it ends (#137).
- The Setup and a real run's start warn when Git has no commit identity (#134).

### Changed
- **New Run screen**: one header for Details, gate answers as cards, a lighter chat.
- **New Home**: what needs you first, the flow as stations, the last watch beside the last 24 hours.
- **New Project screen tabs**: Summary, Runs, Code, Quality, Reports and Settings; a report opens full screen (#139).
- **New PR card** in the Roadmap item, the run and the PRs screen: a result band, its checks as tiles, merge in the card.
- A refactor issue joins the roadmap enabled, and the refactor workflow follows the project's way of working (#132, #130).
- The memory guard is off by default (#129).
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- macOS: the memory guard measures right (#128), the app is named Craftorio in the Dock and the menu (#135), a fork import says it waits for its clone (#126), and the wizard's step 3 has its back arrow (#127).
- A workspaces monorepo or an Electron app is detected as full-stack, not frontend (#141).
- The Product Owner's plan keeps only inputs its workflow accepts, so the roadmap no longer pauses on one (#133).
- The Roadmap's stage menu opens whole inside the window (#131); English left in pt-BR (#121); the wizard and Setup details (#122).
- Rust failures already on the base are filed as red on the base (#120); a new project's repository lives in repos/ (#99).
- The engine is never stopped by the terminal it was started from (the login shell's PATH is read in a session of its own).

## [1.1.1] - 2026-11-28

> A lighter Roadmap, runs that survive a recovery, and the Docs screen offering only what an item still needs.

### Changed
- **The Roadmap draws a stage's items as lanes**: one group per workflow, its stations as columns named once, and one row per run with its status, your actions, a glyph per station and its progress (cost, time); a row opens for the numbers, the summary and the item's actions. The head is lighter: the state pill says the state, and the numbers show what is left first.

### Fixed
- A recovered run keeps its gate wait time, so answering a gate the next morning no longer trips the run's duration limit (#10).
- A run started from the command line owns its folder: the app never resumes it while it still runs, and resuming an ended run stops its leftover processes (#7).
- The Docs screen offers no second epic or plan for an item that already has its issue, and a done item looks done (#12).

## [1.1.0] - 2026-11-27

> Codex as the orchestrator AI, a project from any folder, a new Setup and wizard, and the bugs of the exploratory tests.

### Added
- **Choose the orchestrator AI in the Setup**: Claude Code or Codex. The default workflows use that provider's models, and Codex falls back to the models your account offers, saying which (#97, #111).
- A project can start from any folder on this computer: a plain folder or a repository without commits becomes a new repository from a copy of its files, the original untouched (#98).
- The Product Owner treats public issues as data: the author is marked, injection is filtered, and nothing runs before the owner approves (#90).

### Changed
- **New layout for the first-run Setup and the new-project wizard**: tools as cards, the source as three cards, one thing at a time on step 3 (#100).
- The Supervisor answers a gate alone only with a safe answer; any answer that would merge opens the gate for you, and a gate it crossed is shown on the run (#124).
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- A Codex developer commits in the run's worktree, and a step that leaves no commit fails at once, with its cause (#116).
- A Codex run's screens: unknown cost instead of $0.00, skipped checks read "Skipped", the CLI and model as the step's tag, pt-BR texts (#117).
- Importing a local folder keeps its real remote, or gets the local backlog when it has none (#105); changing the workspace folder refuses a folder with another project's files (#106).
- A wrong repository URL says why in the interface language and leaves no broken project (#107); a new project's name says when it is empty and shows the folder it really gets (#108).
- The wizard: a refused analysis no longer hangs on the analyzing screen, the review no longer claims the map is running, and a URL pasted in the filter finds its repository (#101, #102, #103).
- The base check reads cargo test: failures already on the base are not counted as the change's (#109).
- English texts left in the pt-BR interface, and the Product Owner's input values in pt-BR (#110, #95).
- The E2E step selects exactly the issue's scenarios (#93); the Oracle chat has its fallback model (#77).
- The app window shows the Craftorio icon when run from source.

## [1.0.1] - 2026-11-26

> Fixes from the first real use of 1.0.0: importing and starting a project, the first run, pt-BR, and runs that stopped where nothing was wrong.

### Added
- Runs scan their own commits for secrets (gitleaks) before the review; a finding goes back to the developer (#49).
- The rule check finds the project's own linter and type checker, in fix and refactor too (#50), and covers Rust with cargo clippy (#82).
- A new project's first screen gets screenshots and the visual review (#57).
- Importing a project says what its analyses cost before they run (#74), and a run whose cost is unknown says so (#72).

### Changed
- **The base check is off by default**: whoever wants it turns it on in Settings › Execution (#85).
- The Night watch retries a failed item by default and skips one only when Skip is on (#87).
- A project with no test runner is told so up front, instead of stopping at test_failed (#81).
- The build blocks only on vulnerabilities the change brings; one already on the base is reported, never fixed on the side, and a fix never upgrades a major version.
- In a user's project the UI reviewer follows the project's own conventions, never this app's house rules.
- The app has a new logo.
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- An imported repository can push: its clone uses a protocol that works (#79); a local-path import keeps the repository's name, and a docs-only repository is not detected as Backend (#84).
- A project's UI folders come from its files: no run gets this app's `src/renderer/` default (#80).
- The base check no longer files cancelled or timed-out tests as red on the base (#78).
- A Node project whose .gitignore has `node_modules/` no longer stops at the test step's gate on every round.
- A test script that compiles first (`tsc && node --test dist`) runs the whole suite, never the TypeScript sources alone.
- The suite's test:affected round keeps every workspace's report (#91).
- The onboarding, the refactor workflow, the sidebar's waiting run and the first run read in pt-BR (#37, #40, #41, #70, #83).
- The logo and the Findings capture work in a browser tab on the engine server.

## [1.0.0] - 2026-11-25

> The first release under the name Craftorio. Versions start again; the releases below are of the Multiagent Orchestrator, the same app.

### Added
- **Craftorio**: the new name of the app, its packages and its variables. What an older install left (workspace, settings, account) is still found.
- **Install from one prompt**: an AI session installs the app and the workspace, from [INSTALL.md](INSTALL.md) (#44).
- **The Oracle in the workspace**: a Claude Code or Codex session opened in the workspace folder manages the app, through its control channel (#32, #42, #43).
- A project with no remote gets a local backlog (#25, #35).
- A release run chooses its product, the app or the engine (#46).
- First project onboarding, written as AI-native SDLC documents ([first-project-onboarding](docs/work/2026-10-31-first-project-onboarding/)).

### Changed
- The app and the engine are released apart, from one repository with Turborepo and Changesets.
- The agents run on the current models: Fable 5.2, Sonnet 5.5 and Haiku 5.5 (#56).
- A run that opens a pull request waits in a PR monitor instead of an Approve step.
- The first start after the rename uses this computer's engine, even when the old install was a client of a remote one; its address and token stay saved, and Settings › Execution › Engine switches back (#64).
- **Accept your repository workflows again**: a changed copy must be accepted on the Workflows screen.
- The onboarding, the first issue and the roadmap speak pt-BR (#23, #28, #36).

### Fixed
- Run agents on Claude load the repository's CLAUDE.md / AGENTS.md again (#45).
- A missing dependency in a first run stops once at a gate instead of sending the developer back (#30).
- A simulated run shows no spend (#31).
- The Product Owner drawer does not carry another project's unsent text (#26); Start opens on the project's default workflow (#27).
- Backlog Refresh works on a project created from a local folder: it finds the GitHub or GitLab repository behind the folder, and stops before any model call when there is none (#63, #65).
- The guard for a server left in the foreground stops the right one on Windows and Linux, by its start time, never the one the agent started in the background (#66).

## [1.4.0] - 2026-10-26

> Release candidates before every stable, and the app split into an engine package and modular fronts.

### Added
- Releases as release candidates and stable: one rc per push, and a person promotes the stable.
- The engine discovers channels and areas from the installed fronts (#591).

### Changed
- npm workspaces: `packages/engine`, `packages/shared` and `packages/ui-kit`; the screens move to the build, plan, analyser and ai fronts (#563, #580–#596).
- Electron 45, three 0.186 and Playwright 1.64.

### Fixed
- Simulations use Chromium's mock keychain: no macOS keychain dialog in the smoke test, screenshots or E2E (#584).

## [1.3.0] - 2026-10-23

> The app speaks your language, learns how your project works, and can run on another computer.

### Added
- Interface language: every screen translated, and agents write in the chosen language (#330).
- Ways of working: an analysis seed reads the repository and composes the workflows (#487).
- Repository workflows: `.multiagent/project.yaml`, accepted per commit (#485).
- Remote engine: the desktop app as a window onto an engine on another computer (#420).
- A live terminal on deterministic steps: follow a suite, E2E or screenshots step as it runs (#465).
- The roadmap bar shows what the planned roadmap costs and how long it takes, per release (#421).

### Fixed
- The roadmap no longer refetches the whole backlog on every run event (#491).
- A repository copy of a workflow no longer shadows the owner's edited copy (#554).

### Security
- Open-source readiness checklist and security review (#484).

## [1.1.2] - 2026-10-13

### Changed
- Type checking with `checkJs` and JSDoc types, file by file, with a ratchet (#346).
- Simulation as injected machine adapters instead of mock branches in the engine (#353).

## [1.1.1] - 2026-10-13

### Added
- Contract tests over HTTP against any engine URL, and a version handshake (#339).
- The session tail and control client as Rust binaries: the packaged app needs no Node (#342).

## [1.1.0] - 2026-10-12

> Watch a workflow run as a 3D floor.

### Added
- Run 3D view: a workflow run as a floor of steps and agents, live and in replay, dark or light.
- A review step writes the release summary shown at the Ship gate (#290).

## [orchestrator-1.0.0] - 2026-10-05

> The first stable release.

### Added
- Multi-agent workflows in YAML, run by Claude Code, Codex CLI and Grok Build as headless agents.
- A deterministic engine, with an AI supervisor called when a step fails.
- Human approval gates that no automation crosses.
- The roadmap with cut lines, and the release workflow with a human-only Ship gate (#260).
- Windows, macOS and Linux builds.
