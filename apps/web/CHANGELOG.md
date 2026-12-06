# @craftorio/web

## 1.9.0

### Patch Changes

- Updated dependencies [6fad88c]
- Updated dependencies [3f50de3]
- Updated dependencies [6507eda]
- Updated dependencies [20d14d7]
- Updated dependencies [4a6de3f]
- Updated dependencies [5c1eeb4]
- Updated dependencies [b917db4]
- Updated dependencies [f88e17d]
- Updated dependencies [df1d4e5]
- Updated dependencies [6a100d9]
- Updated dependencies [87a7cea]
  - @craftorio/front-build@1.9.0
  - @craftorio/ui-kit@1.9.0
  - @craftorio/front-analyser@1.9.0
  - @craftorio/front-plan@1.9.0
  - @craftorio/front-ai@1.9.0

## 1.8.1

### Patch Changes

- Updated dependencies [c3fe0b7]
  - @craftorio/front-build@1.8.1
  - @craftorio/front-ai@1.8.1
  - @craftorio/front-analyser@1.8.1
  - @craftorio/front-plan@1.8.1
  - @craftorio/ui-kit@1.8.1

## 1.8.0

### Patch Changes

- 7c7ffde: Runs: Workflows › Runs is redesigned, its data the engine's new read-only `runs:board` and `runs:board-detail`. At the top: indicators (runs going on and agents working, what waits for you and since when, the last 24 h against the 24 h before, today's spend and its cost per run, the period's average duration and rounds), then "Needs you" (open gates, paused runs, failures nobody resumed). Status chips, workflow, origin (manual, roadmap stage, pipeline, child run) and period filters, Simulated and the search narrow the list. In progress: one lane per workflow with the Roadmap's stations as columns, each run's station pill and estimated progress. Finished: the runs by day in your time zone, with their stations, duration against the workflow's usual time, cost and result (PR merged or open, merged locally, child runs delivered), a parent's child runs under it. A click selects a run (its steps at the right: who worked there, time, cost, rounds, the failed tests) and opens the run's card under it: Resume from step…, Send to supervisor, Open run, its sessions with their terminals, its Artifacts and its Repository. Projects › Project keeps its run list.
- Updated dependencies [09b9ab9]
- Updated dependencies [12e5d01]
- Updated dependencies [7c7ffde]
  - @craftorio/front-build@1.8.0
  - @craftorio/ui-kit@1.8.0
  - @craftorio/front-ai@1.8.0
  - @craftorio/front-analyser@1.8.0
  - @craftorio/front-plan@1.8.0

## 1.7.0

### Patch Changes

- ccb0e13: Releases (#270): the Releases screen is redesigned, its data the engine's new `releases:overview`. At the top: indicators (time since the last release, what waits for the next ship, its cost, the last release's tests, the time between releases) and the steps of a release in the project's release flow. The next release follows that flow: the roadmap's release and its progress, every merge, release train, or RC → stable. The version comes from the roadmap's name or the issues' labels, with "Why vX?" naming the issues that decided it, and the last releases and "Suggest version" sit above it. The issues come with kind, area, weight and run cost, and the notes have Preview / Edit / Regenerate (it asks first when you edited them). "Ready to ship?" sits beside "Run the release checks". Release candidates show in every flow, each with Hold and Promote to stable. The shipped releases are a timeline with kinds, areas, tests and buttons for their issues, notes, run summary and map; another product's release says which. A compare page takes any two releases, or a release and the next. Developer mode alone keeps the flow switcher and a mock, to see every flow. What the engine does not keep yet (the train's schedule, #269; a release per merge) says so.
- Updated dependencies [a02c1f3]
- Updated dependencies [db37f97]
- Updated dependencies [af3496e]
- Updated dependencies [ba3fdde]
- Updated dependencies [10aa080]
- Updated dependencies [ccb0e13]
- Updated dependencies [0e40bfa]
- Updated dependencies [741f727]
  - @craftorio/front-plan@1.7.0
  - @craftorio/front-analyser@1.7.0
  - @craftorio/ui-kit@1.7.0
  - @craftorio/front-build@1.7.0
  - @craftorio/front-ai@1.7.0

## 1.6.0

### Patch Changes

- Updated dependencies [a60adf7]
  - @craftorio/front-analyser@1.6.0
  - @craftorio/front-ai@1.6.0
  - @craftorio/front-build@1.6.0
  - @craftorio/front-plan@1.6.0
  - @craftorio/ui-kit@1.6.0

## 1.5.0

### Patch Changes

- Updated dependencies [0596646]
- Updated dependencies [87230b4]
- Updated dependencies [0073a11]
- Updated dependencies [b73c3bc]
- Updated dependencies [c94554c]
- Updated dependencies [23e6c74]
- Updated dependencies [8fd356b]
- Updated dependencies [3f73ac4]
- Updated dependencies [85e089e]
  - @craftorio/front-build@1.5.0
  - @craftorio/front-plan@1.5.0
  - @craftorio/ui-kit@1.5.0
  - @craftorio/front-ai@1.5.0
  - @craftorio/front-analyser@1.5.0
