---
"@craftorio/desktop": minor
---

The E2E test writer extends the screen's existing scenarios (#219): the bundled skills and workflows add an issue's checks to the scenario that already walks the path, tagged with the issue, and add a scenario only for a new path, never a feature file per issue. In this repository each suite of `e2e-suites.json` has a budget of scenarios and step definitions that `npm run check` enforces.
