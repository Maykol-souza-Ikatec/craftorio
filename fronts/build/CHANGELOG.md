# @craftorio/front-build

## 1.11.1

No changes in this release.

## 1.11.0

### Minor Changes

- 3c5ee61: The Refactor workflow has a contract kind (#495): `keep` (default, no test may change), `move` (test files may move to a path the suite runs and update their require/import paths; the suite checks the test file count and the tests run are the same as at the pinned tests' commit) or `change` (the test writer migrates the callers' tests along the issue's old → new contract map after the developer). Set it on the run or label the issue `refactor:move` / `refactor:change`; the run screen shows it.

### Patch Changes

- d5d3336: A release starts from the project's default branch, no longer from the branch the latest local run merged into (#500); the Releases screen shows that branch under "Release from" before Run checks, where a project that releases from another branch can type it.

## 1.10.0

### Minor Changes

- 218712c: Auto-merge per project (#422): turn it on in Project Settings (or `auto_merge` in `.craftorio/project.yaml`) and Craftorio merges a run's PR/MR itself, with the project's merge method, once every required check is green and no review is pending; it never bypasses branch protection, says on the run and the PRs screen why the platform refused, sends a red check back to the CI fix path, and never merges a Fork + PR run.
- 8e7a90d: Backlog's New issue (#403) is the screen's primary button and opens an issue form instead of the Start workflow drawer: "What needs to be done?", the type as Feature / Fix / Other, "Breaks compatibility", the workflow folded under "How the issue is created", and one "Create issue" next to "Create and write another".
- e86b69b: Importing a project keeps its documents local by default (#475): the wizard's documents question opens with **Local only** picked, so Craftorio never commits intents, specs and plans into a repository you imported unless you choose it. Each answer now says what it commits where. A project Craftorio creates still defaults to **This repository**; existing projects keep their current location, and Project Settings › Documents still moves them at any time.
- 0778f30: Human gates in one fixed shape (#438): what happened, the recommended option with its reason, one consequence per option and collapsed details; every bundled gate recommends an option, the supervisor's diagnosis comes in short fields, a shape check runs before a gate opens, and the gate card (run screen and run chat) pre-selects the recommended option instead of the first one, with Stop the run always last.
- b1c0da8: Issue dependency links (#381): issues carry `## Depends on` / `## Blocks` (GitHub's native "blocked by" or GitLab's blocking links when the API answers), the Backlog shows "depends on #n · blocks #m", the roadmap fills `dependsOn` from them and holds an item that depends on or shares expected files with a running one ("waits for #413: same file settings.js"), and run prompts and the Product Owner get a short dependency map.
- 6c22566: PR review (#421): with `pr_review` on in `.craftorio/project.yaml`, Craftorio reviews each new head commit of a pull request a person opened with its code reviewer (and, when screens changed, the UI Reviewer against the linked issue's frames), posts the score and line notes on the PR (a GitLab MR discussion), approves or requests changes per the project's threshold, never merges, and shows the review's status, score and cost against its budget on the PRs screen.
- 3c33815: The Roadmap header reads clearly (#405): its numbers are Planned (what is left), Done, Forecast ("No planned items" when nothing is left) and Spent, always with its unit; "Ask the Product Owner for a proposal" opens a drawer whose field has a visible label; with no stage, its primary action is "Plan Backlog issues" and the Backlog's "New issue…" no longer shows there.
- 82545bd: Run queue (#424): the Runs screen shows a Queue section (position, title, issue, why it waits and since when; runs going back to fix their PR go first) and a Waiting section (runs waiting for a merge or a person's answer, with the PR or gate link), and a sidebar indicator ("2 queued · 3 waiting", hidden at zero) opens a panel listing the queue with links to each run or roadmap item; both update live.
- 74b086d: Run screen: one tab row (Summary · Artifacts · Sessions · Events · Chat · 3D, a run still opens on Artifacts), a breadcrumb "Runs › workflow · #issue (or short run id) › run title" back to the Runs list, and Events as a table: time, translated type with its code, step and a one-line summary, "View JSON" per row, chips by type (Steps, Sessions, Logs, Actions), a search and "showing N of M". The "Saved to issue" date follows the interface language.
- 5515000: A run that only waits (for its pull request's merge or for a person at a gate) gives its run slot back: another run can start in its place. A red check, a merge conflict or a review fix puts it back in the queue for a free slot; the roadmap's next stage no longer waits for merges, except items that depend on one; the Roadmap and the run screen show the slots in use vs the runs waiting (#423).

### Patch Changes

- e9f6348: Auto-merge really merges (#439): a run started with the project's Merge automático on (feature, fix, refactor…) now merges its green PR itself, whatever inputs its workflow declares, and keeps the setting when resumed or recovered; the PRs screen says "merging" only while a live run with auto-merge on waits on the PR, otherwise the real state (waiting for checks, refused, off for this run, no run merging it).
- c96d797: Backlog readability (#404): a row shows the issue's full title once and its state in words (Open, Closed, Archived), "Updated" is one column header, the tabs carry their counts ("Issues · 4 | Epics · 0"), and the Epics tab of a local project explains a local epic instead of GitHub's, with one "Organize into epics…" and auto-place only once an epic exists.
- a046836: In the workflow Builder, Save is the primary button and Run stays disabled until the workflow has a name and every step a task, saying what is missing next to it ("Missing: name and step 1 task") (#408); the Builder's categories, agent sources, folder access, reviewer and effort labels are translated (the saved YAML values do not change).
- a92532b: After the developer pushes a CI fix, the run waits for the new commit's checks without an agent (no CI pusher or supervisor session while a job still runs), and the PR card and the PRs screen say how many checks still run next to a failed one (#447).
- 0f5b32c: A release of a project without products follows the repository's own tag convention (#314): where the tags are v0.1.0, v0.2.0, a release named 0.3.0 (or v0.3.0) is tagged v0.3.0, where they are 1.4.0, 1.5.0 it is tagged 1.6.0, and with no tags yet the name is used as typed. The new release form shows "Tag: v0.3.0" as you type, and the Ship gate says which tag Ship creates.
- b2cee23: PRs screen (#317): on a pull request your own account opened, Approve and Request changes are disabled with a line saying why and a Merge link next to it, and a review GitHub refuses shows a plain sentence in the app's language instead of its raw JSON, with that answer behind Details.
- 4c999df: The Roadmap's live refresh (every 5 s while a run is active) no longer takes the keyboard focus away from a stage's ⋮ button or "Disabled" badge, and the Ship gate's Details open on the release summary again, before the gate's facts (#481).
- 75bd28f: Runs and Artifacts: in Simulation mode simulated runs are listed (and counted in the Runs summary) by default; with Simulation mode off they stay hidden. When they are hidden, Runs shows "N simulated runs hidden · Show" under its toolbar, and Artifacts' "Show N more" is translated.
- 0c32092: The new-project wizard's step 3 follows the way of working the repository declares in `.craftorio/project.yaml` (`kinds.feature` / `kinds.fix` `mode`) before the one guessed from the git history, says "from .craftorio/project.yaml" beside it, and shows the manifest's errors when they void it (#315). A repository you can't push to still keeps your fork choice.
- 48fd4c8: The Feature cards of the new-project wizard's step 3 and of the project's Workflows settings say what the run does: "tests first" (the acceptance tests from the issue before the code) and "code first", with "· with E2E" only when the project has an E2E suite; a project without one gets one Fix card per mode instead of an "…, then E2E" card that runs the same, and its reason line says code first writes the acceptance tests after the code (#316). Saved projects and runs keep their variants.

## 1.9.0

### Minor Changes

- 6fad88c: A breaking change is a modifier of any workflow that can carry it (#288): mark an issue "Breaking change" when you create it (or the Product Owner marks it at triage) and the Backlog and roadmap show a breaking badge. The feature, fix, refactor, deps and CI workflows then write migration notes (with deprecations and docs), commit with `!` and a `BREAKING CHANGE:` footer, and always stop at a human gate showing the notes before they merge; the release suggestion becomes major.
- 3f50de3: A CI workflow changes the pipeline and the release process through a pull request proven on the platform (#285): the developer edits the pipeline (or applies a release-flow template: milestone, per merge, train, release candidates + stable), validates it locally and lists the secrets you must add, the pull request's checks run in the PR monitor (red goes back with the job log), and you approve a before/after of the release process before the merge. "Change to release candidates" on the Releases screen starts it, and the project's release flow follows once the pull request is merged.
- 6507eda: Documents can live only on this machine (#304): Project Settings › Documents and the project wizard offer **Local only**, a git folder in the workspace that is never pushed. The wizard asks where the documents live (this repository, another repository, local only) when a project is created or imported. sdlc-release writes `deploy.md` in the documents' location and moves an initiative to `stage: released` with its version once the release holds its last issue; it pushes the documents repository when the project's documents push is on. A new documents repository is not created by Craftorio yet: the choice is refused with what to do.
- 20d14d7: Issues carry their intent (#277): a `type:<t>` label (feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert) is picked in New issue (with a suggestion from the title), proposed with its reason by the Product Owner at triage (the owner confirms or changes it on the draft before Create), picked on an Inbox card (its issues are filed with it), created on GitHub when missing when an issue is filed, read from the legacy `bug` / `enhancement` labels and GitHub's native issue type, and shown as a chip on Backlog rows, roadmap items and the issue's detail.
- 4a6de3f: Each issue type runs its default workflow (#278): the kinds map covers the 11 types (docs → write-doc, build → deps, test, perf, ci, revert…), picked from the project's choice, then `.craftorio/project.yaml` `kinds`, then the bundled default; a type whose workflow is not installed runs Feature (Fix for revert) and its roadmap item says so; Project Settings lists every type with its workflow, editable. Projects without type labels behave as before.
- b917db4: Craftorio reads how an imported project releases (#286): its tags, CI release jobs, changesets, semantic-release or release-please, changelog and checksums. The import sets the project's release flow from it, the wizard's analysis step shows the process found (still editable), and the Releases screen's "Release process" card lists the gaps and risks (no tag-triggered build, no changelog, versions out of sync, release candidates published as latest), each with Apply, which files the suggested change as a ci issue. Nothing changes until you apply, and it works offline from the files.
- 6a100d9: Workflows per issue type (#291): Project Settings › Workflows lists the 11 issue types with their workflow (badged default, adjusted, from the repository or coming soon with the workflow that runs instead), mode and proof, with filters and "Restore defaults"; the project wizard's step 3 shows the same grid pre-filled with the defaults and the analysis's adjustments (with their reason). Each choice is saved as the type's entry in the project's `workflowKinds`, the one the engine runs.
- 87a7cea: The Workflows screen (#289) groups the workflows by intent: Code & Build first, with one card per issue type (its workflow, what it proves, steps, mode, Default / Adjusted), the filters All / Adjusted / Not installed and an "Import a workflow" card; Ship & Maintain below it (release, security, test backfill, sync fork); Planning & Design beside Monitor & Improve. The AI Arena stays in the sidebar only.

### Patch Changes

- 5c1eeb4: The Product Owner's recommendation names Test backfill by its own title again, instead of "Test, backfill" (a variant of the bundled Test workflow).
- f88e17d: Releases read the intent (#280): the suggested version comes from the issues' types and the commits' prefixes since the last release (breaking → major, feat → minor, fix/perf → patch, others no bump), the reason names the issues that decided it, and changesets still win with a mismatch pointed out; release notes group by type (Breaking changes, Features, Fixes, Performance, Other) in en and pt-BR, so work merged without a changeset still reaches them.

## 1.8.1

### Patch Changes

- c3fe0b7: Releases (#270): the screen fetches origin (at most every 5 minutes) and, when the local main is behind it, says so in "Ready to ship?" and keeps Run checks off until it is updated.

## 1.8.0

### Minor Changes

- 7c7ffde: Runs: Workflows › Runs is redesigned, its data the engine's new read-only `runs:board` and `runs:board-detail`. At the top: indicators (runs going on and agents working, what waits for you and since when, the last 24 h against the 24 h before, today's spend and its cost per run, the period's average duration and rounds), then "Needs you" (open gates, paused runs, failures nobody resumed). Status chips, workflow, origin (manual, roadmap stage, pipeline, child run) and period filters, Simulated and the search narrow the list. In progress: one lane per workflow with the Roadmap's stations as columns, each run's station pill and estimated progress. Finished: the runs by day in your time zone, with their stations, duration against the workflow's usual time, cost and result (PR merged or open, merged locally, child runs delivered), a parent's child runs under it. A click selects a run (its steps at the right: who worked there, time, cost, rounds, the failed tests) and opens the run's card under it: Resume from step…, Send to supervisor, Open run, its sessions with their terminals, its Artifacts and its Repository. Projects › Project keeps its run list.

### Patch Changes

- 09b9ab9: Releases (#270): with no commit since the last release's tag and no issue, the screen says "Nothing to release since vX" and its Run checks and Regenerate buttons are off, saying why.
- 12e5d01: Releases (#270): the steps bar follows the release run (Checks while it runs, Ship at its Ship gate, a link to the run on the current step), and so does "Ready to ship?" (its suites one by one with their counts, the notes the run wrote, green at the Ship gate); `releases:list`'s run says which gate it waits at (`gate`) and how its notes and suites stand (`steps`).

## 1.7.0

### Minor Changes

- ccb0e13: Releases (#270): the Releases screen is redesigned, its data the engine's new `releases:overview`. At the top: indicators (time since the last release, what waits for the next ship, its cost, the last release's tests, the time between releases) and the steps of a release in the project's release flow. The next release follows that flow: the roadmap's release and its progress, every merge, release train, or RC → stable. The version comes from the roadmap's name or the issues' labels, with "Why vX?" naming the issues that decided it, and the last releases and "Suggest version" sit above it. The issues come with kind, area, weight and run cost, and the notes have Preview / Edit / Regenerate (it asks first when you edited them). "Ready to ship?" sits beside "Run the release checks". Release candidates show in every flow, each with Hold and Promote to stable. The shipped releases are a timeline with kinds, areas, tests and buttons for their issues, notes, run summary and map; another product's release says which. A compare page takes any two releases, or a release and the next. Developer mode alone keeps the flow switcher and a mock, to see every flow. What the engine does not keep yet (the train's schedule, #269; a release per merge) says so.
- 0e40bfa: A release block placed from a release run with no entry (failed, held) can leave the roadmap too (#253): its ⋮ menu offers "Remove from the roadmap"; `roadmap:remove-release` also takes a `version` (`removeRoadmapRelease(projectId, releaseId, version)`), hides that version (`removedReleases`), records the edit for Undo and refuses while its run goes or when the Roadmap draws no such release; any new release run of that version (started, resumed) shows it again.

## 1.6.0

No changes in this release.

## 1.5.0

### Minor Changes

- 87230b4: The PRs screen works on GitLab projects too (#230): merge requests listed by state with their counts, the detail with its run, timeline, changes, commits and discussions (resolved ones too), reply / resolve / comment / approve, the review draft published on GitLab, merge and close, the MR's pipeline jobs as its checks (a failed job's log from its trace, Rerun retries the job, "Open a fix run" on the MR's branch), all through glab; the screen says MR / merge request and links to GitLab. What GitLab lacks is said, not faked: "request changes" answers that GitLab has no such review, and "since my review" stays empty.
- c94554c: The PRs screen's Preview shows a pull request's checks (#229): status, duration and a link to the platform, a failed check's last log lines, Rerun (`pulls:rerunCheck`) and, on an open pull request no run opened, "Open a fix run" (`pulls:fixRun`: the project's Fix workflow on the pull request's branch, Remote mode, never merged by itself; refused on a fork's pull request).
- 23e6c74: The PRs screen's Preview shows any pull request's detail from the platform (#226: channel `pulls:detail`): its description, labels and reviewers, the run that opened it with its gates (status, who, when) and fix rounds, one timeline of the run's and the PR's events with each actor, and why a PR that cannot be read is not shown.
- 8fd356b: The PRs screen's Preview shows a pull request's Files changed and Commits from the platform (#227): each file's status, +/- and diff with line numbers (a large file loads alone, channel `pulls:files`), a commit's own changes, the commits with their author, age and CI, a "Since my review" toggle, and "viewed" marks kept per PR and file (channel `pulls:viewed`).
- 3f73ac4: The PRs screen's Preview shows every review thread (resolved ones collapsed, the agents' answers marked with their round), the reviews and the PR's diff, and acts on them (#228): reply to and resolve a thread, comment on a diff line into a review draft kept by the app, publish the draft on GitHub as one review (comment, approve or request changes) or send its comments to the run's agents as a fix round; a refused action says why (a missing permission by name) and nothing is posted twice.
- 85e089e: The PRs screen is the new GitHub-like experience for everyone (#231): no Preview tab, no sample data; the selected PR offers Merge, Merge ignoring protection and Close (the stack still merges from its bottom), and the run's PR card has "Open in PRs", which shows that PR's details on the PRs screen.

### Patch Changes

- 0596646: Backlog: "Show on the map" in an issue's ⋯ menu closes the menu, which no longer stays open over the next issue's row once the city modal closes.
