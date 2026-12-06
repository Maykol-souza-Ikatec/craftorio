---
"@craftorio/engine": minor
"@craftorio/shared": patch
---

Perf workflow (#281): the test writer pins the behaviour, a new `measure` step (no agent) runs the issue's measure N times on the base and on the change (median and spread), and the run gates on the issue's target with no tracked measure regressing (at most 3 rounds, then a human gate with the before/after table), then the suite, the review and the merge as in feature.
