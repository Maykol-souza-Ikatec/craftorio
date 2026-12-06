# @craftorio/front-build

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
