---
"@craftorio/engine": patch
---

Roadmap (#524): when a run's auto-merge has requested or done the merge of its PR/MR, the roadmap waits for that merge to land before starting the next stage, so the next runs branch from a base that has the change; a PR a person merges still lets the next stage go on (#423).
