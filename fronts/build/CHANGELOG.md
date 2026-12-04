# @craftorio/front-build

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
