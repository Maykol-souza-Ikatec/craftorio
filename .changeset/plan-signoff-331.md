---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/front-plan": minor
"@craftorio/shared": minor
---

A plan's sign-off finishes the job (#331): before the click it lists the issues it will create (title, labels, the language chosen right there), the epic they go under (an existing epic of the item first, otherwise a new one) and the roadmap stage (a new stage, the next open stage, or not on the roadmap now); after the issues are filed they are linked as sub-issues of the epic and placed on the roadmap, and the done state shows their numbers, the epic link, the stage and "Open the Roadmap", with "Try again" when the placement fails.
