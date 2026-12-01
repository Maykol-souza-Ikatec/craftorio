---
"@craftorio/contract": minor
"@craftorio/engine": minor
---

A release block can leave the roadmap (#210): the new channel `roadmap:remove-release` (`removeRoadmapRelease(projectId, releaseId)`) drops a release entry that is not running (its cut line and block), records the edit for Undo and keeps its run in the history.
