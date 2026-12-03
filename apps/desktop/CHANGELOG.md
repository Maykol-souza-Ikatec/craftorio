# @craftorio/desktop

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
