---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/front-build": minor
"@craftorio/shared": patch
---

A release block placed from a release run with no entry (failed, held) can leave the roadmap too (#253): its ⋮ menu offers "Remove from the roadmap"; `roadmap:remove-release` also takes a `version` (`removeRoadmapRelease(projectId, releaseId, version)`), hides that version (`removedReleases`), records the edit for Undo and refuses while its run goes or when the Roadmap draws no such release; any new release run of that version (started, resumed) shows it again.
