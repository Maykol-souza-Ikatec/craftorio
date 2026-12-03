# @craftorio/front-build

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
