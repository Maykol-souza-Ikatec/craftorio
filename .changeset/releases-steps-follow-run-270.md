---
"@craftorio/front-build": patch
"@craftorio/engine": patch
"@craftorio/shared": patch
---

Releases (#270): the steps bar follows the release run (Checks while it runs, Ship at its Ship gate, a link to the run on the current step), and so does "Ready to ship?" (its suites one by one with their counts, the notes the run wrote, green at the Ship gate); `releases:list`'s run says which gate it waits at (`gate`) and how its notes and suites stand (`steps`).
