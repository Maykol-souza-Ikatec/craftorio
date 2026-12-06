---
order: 173.5
---

<!-- section:workflows -->
## Revert (`workflows/revert.yaml`)

Code & Build (#287). Undoes a merged change and proves it: find (the commits of input `issue` or of input
`run` on the base branch) → revert (`git revert`, newest first, one commit each: `revert: <original subject>`
with `This reverts commit <sha>.`; never a history rewrite) → the whole suite → regression check (the failing
test or scenario of input `regression`, else the issue's, must now pass) → the reverted issue is reopened with
a comment linking the revert and the proof. A revert with conflicts goes to the developer (resolve_conflicts),
then through the same suite and regression check; a suite broken by the revert goes back to the developer twice,
then to you. A regression still there lands nothing and reopens nothing: you look for more commits or stop.
`mode` as Fix: Local merges and pushes; Remote and Fork + PR open a pull request.
