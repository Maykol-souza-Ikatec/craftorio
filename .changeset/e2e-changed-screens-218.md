---
"@craftorio/desktop": minor
"@craftorio/engine": patch
---

A development run's E2E step runs the smoke set, the issue's scenarios and the suite of each screen it changed (#218: `--changed <base branch>`, input `e2e_selection` keeps "smoke only"); `@slow` and `@webgl` scenarios are left out by default (`CRAFTORIO_E2E_SLOW=1`, `CRAFTORIO_E2E_WEBGL=1`) and the release runs every lane (`--all-lanes`, input `e2e_lanes`).
