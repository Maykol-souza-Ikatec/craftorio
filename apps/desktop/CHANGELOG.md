# @craftorio/desktop

## 1.11.1

### Patch Changes

- e950e34: On Windows a run whose merge hits a conflict no longer stays stuck in the middle of a rebase: the engine finds the rebase folder by the path git reports and aborts it as on Linux (#501). v1.11.0's Windows build failed on it and that release was not published.
- @craftorio/web@1.11.1
  - @craftorio/front-ai@1.11.1
  - @craftorio/front-analyser@1.11.1
  - @craftorio/front-build@1.11.1
  - @craftorio/front-plan@1.11.1
  - @craftorio/ui-kit@1.11.1

## 1.11.0

### Patch Changes

- b67c42e: The Feature workflow's develop prompt is shorter again, so it stays under its 36K budget on Windows too, where every agent also gets the UTF-8 reading line (#497): v1.10.0's Windows build failed on it and the release was not published.
- Updated dependencies [3c5ee61]
- Updated dependencies [d5d3336]
  - @craftorio/front-build@1.11.0
  - @craftorio/ui-kit@1.11.0
  - @craftorio/web@1.11.0
  - @craftorio/front-ai@1.11.0
  - @craftorio/front-analyser@1.11.0
  - @craftorio/front-plan@1.11.0

## 1.10.0

### Patch Changes

- f14cddc: The desktop app no longer crashes with an "EPIPE: broken pipe" error dialog when the terminal or redirected output it was started from goes away (#355): its console writes are dropped and the app keeps running.
- b2cee23: PRs screen (#317): on a pull request your own account opened, Approve and Request changes are disabled with a line saying why and a Merge link next to it, and a review GitHub refuses shows a plain sentence in the app's language instead of its raw JSON, with that answer behind Details.
- Updated dependencies [306dbf5]
- Updated dependencies [218712c]
- Updated dependencies [e9f6348]
- Updated dependencies [8e7a90d]
- Updated dependencies [c96d797]
- Updated dependencies [a046836]
- Updated dependencies [a92532b]
- Updated dependencies [80ebcf5]
- Updated dependencies [26baed7]
- Updated dependencies [9129b12]
- Updated dependencies [7273887]
- Updated dependencies [c783fbe]
- Updated dependencies [5f6e0d0]
- Updated dependencies [8762ec2]
- Updated dependencies [4902951]
- Updated dependencies [df60884]
- Updated dependencies [d3a7150]
- Updated dependencies [e86b69b]
- Updated dependencies [90f1cd4]
- Updated dependencies [7d8a7e5]
- Updated dependencies [ffad66f]
- Updated dependencies [e798250]
- Updated dependencies [6c4afed]
- Updated dependencies [b2c2ab3]
- Updated dependencies [1cea38e]
- Updated dependencies [9793599]
- Updated dependencies [0778f30]
- Updated dependencies [5574ce6]
- Updated dependencies [ce2db4e]
- Updated dependencies [b1c0da8]
- Updated dependencies [b1e7618]
- Updated dependencies [6d4f98a]
- Updated dependencies [b382495]
- Updated dependencies [9052b71]
- Updated dependencies [5ac634d]
- Updated dependencies [b7d6df0]
- Updated dependencies [a248d77]
- Updated dependencies [72ac352]
- Updated dependencies [b54ec63]
- Updated dependencies [77ea9ae]
- Updated dependencies [6c22566]
- Updated dependencies [0f5b32c]
- Updated dependencies [62aeac7]
- Updated dependencies [b2cee23]
- Updated dependencies [4c999df]
- Updated dependencies [3c33815]
- Updated dependencies [82545bd]
- Updated dependencies [74b086d]
- Updated dependencies [aa38703]
- Updated dependencies [9ae8eb4]
- Updated dependencies [a7df270]
- Updated dependencies [75bd28f]
- Updated dependencies [f8274f8]
- Updated dependencies [f534b20]
- Updated dependencies [26e21aa]
- Updated dependencies [5515000]
- Updated dependencies [0c32092]
- Updated dependencies [48fd4c8]
- Updated dependencies [4d7b730]
  - @craftorio/front-ai@1.10.0
  - @craftorio/ui-kit@1.10.0
  - @craftorio/front-analyser@1.10.0
  - @craftorio/front-build@1.10.0
  - @craftorio/front-plan@1.10.0
  - @craftorio/web@1.10.0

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
  - @craftorio/web@1.9.0
  - @craftorio/front-ai@1.9.0

## 1.8.1

### Patch Changes

- Updated dependencies [c3fe0b7]
  - @craftorio/front-build@1.8.1
  - @craftorio/web@1.8.1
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
  - @craftorio/web@1.8.0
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
  - @craftorio/web@1.7.0
  - @craftorio/front-ai@1.7.0

## 1.6.0

### Patch Changes

- Updated dependencies [a60adf7]
  - @craftorio/front-analyser@1.6.0
  - @craftorio/web@1.6.0
  - @craftorio/front-ai@1.6.0
  - @craftorio/front-build@1.6.0
  - @craftorio/front-plan@1.6.0
  - @craftorio/ui-kit@1.6.0

## 1.5.0

### Minor Changes

- 6450e54: A development run's E2E step runs the smoke set, the issue's scenarios and the suite of each screen it changed (#218: `--changed <base branch>`, input `e2e_selection` keeps "smoke only"); `@slow` and `@webgl` scenarios are left out by default (`CRAFTORIO_E2E_SLOW=1`, `CRAFTORIO_E2E_WEBGL=1`) and the release runs every lane (`--all-lanes`, input `e2e_lanes`).
- 97c5a3e: The E2E test writer extends the screen's existing scenarios (#219): the bundled skills and workflows add an issue's checks to the scenario that already walks the path, tagged with the issue, and add a scenario only for a new path, never a feature file per issue. In this repository each suite of `e2e-suites.json` has a budget of scenarios and step definitions that `npm run check` enforces.
- 052944d: The PRs screen's Preview tab lists open, merged and closed pull requests from the platform (#225): `pulls:list` takes a `state`, filters (author, from a run, CI, review, search) and a `cursor`, and answers with the counts per state, one page of pulls with the contract's fields (`group`, `next`, merged by and when) and a `nextCursor`; the platform's rate limit errors show on the screen.
- 26d458c: A release run writes its release notes (#224): after the version, a `## [x.y.z] - date` section (Added / Changed / Fixed, `#n` per item) goes to the product's changelogs (`CHANGELOG.md` and `CHANGELOG.pt-BR.md` for the app, `packages/engine/CHANGELOG.md` for the engine), from the changesets and the issues merged since its last tag, and the Ship gate shows it.

### Patch Changes

- 37b77c3: Develop's request budget follows the issue's complexity (#236): in this repository's tests-first workflows, develop's first visit gets 60 model requests at complexity 3 and above (an unknown complexity counts as 3) and 40 below 3; fix rounds keep 40.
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
  - @craftorio/web@1.5.0
  - @craftorio/front-ai@1.5.0
  - @craftorio/front-analyser@1.5.0
