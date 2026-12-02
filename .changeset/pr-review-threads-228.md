---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/front-build": minor
"@craftorio/shared": patch
"@craftorio/ui-kit": patch
---

The PRs screen's Preview shows every review thread (resolved ones collapsed, the agents' answers marked with their round), the reviews and the PR's diff, and acts on them (#228): reply to and resolve a thread, comment on a diff line into a review draft kept by the app, publish the draft on GitHub as one review (comment, approve or request changes) or send its comments to the run's agents as a fix round; a refused action says why (a missing permission by name) and nothing is posted twice.
