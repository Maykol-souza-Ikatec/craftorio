---
"@craftorio/shared": minor
"@craftorio/front-build": patch
---

The PR card follows the owner's redesign, the same on the Roadmap, the run (chat and screen) and the PRs screen's
entries. The result leads as a band in the state's colour (green ready, blue waiting for CI or a fix, amber changes or
approvals asked, red blocked), with what blocks the merge under it; CI, Review, Conflicts and Comments sit side by side
as tiles, each with its icon. The buttons' row gains "Open on GitHub" / "Open on GitLab" (also once merged); Close
reads "Close PR" / "Close MR" and sits apart at the row's end. Merge happens in the card itself: its button says
"Merging…" while it runs, and the card shrinks to "Merge done". In Portuguese the button reads "Fazer merge".
