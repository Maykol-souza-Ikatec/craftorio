---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/front-build": patch
---

Releases read the intent (#280): the suggested version comes from the issues' types and the commits' prefixes since the last release (breaking → major, feat → minor, fix/perf → patch, others no bump), the reason names the issues that decided it, and changesets still win with a mismatch pointed out; release notes group by type (Breaking changes, Features, Fixes, Performance, Other) in en and pt-BR, so work merged without a changeset still reaches them.
