---
"@craftorio/engine": patch
---

sdlc-record never loses a run (#313): a plan written without a `## Progress` table gets one, one row per step of its order of work (else one per issue of the run), with the run's row marked, in both languages; plan-writing now always ends the plan with that table.
