---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/front-build": minor
"@craftorio/shared": minor
---

A run that only waits (for its pull request's merge or for a person at a gate) gives its run slot back: another run can start in its place. A red check, a merge conflict or a review fix puts it back in the queue for a free slot; the roadmap's next stage no longer waits for merges, except items that depend on one; the Roadmap and the run screen show the slots in use vs the runs waiting (#423).
