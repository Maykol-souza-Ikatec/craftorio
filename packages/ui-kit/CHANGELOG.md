# @craftorio/ui-kit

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
