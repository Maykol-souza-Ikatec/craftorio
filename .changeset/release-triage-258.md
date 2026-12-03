---
"@craftorio/engine": minor
---

Release workflow (#258): a red suite goes to a triage first. The developer classifies each failure as a stale test, a regression, the environment or a flaky test, with its evidence, and changes no file. Stale tests are updated in a new `fix_tests` step, the only one that may edit tests, each citing the issue or commit that decided the new behaviour. Regressions go to the production fix as before. The machine or a flaky test reruns the red suite once. The release summary and the Ship gate list every test updated, to check before shipping.
