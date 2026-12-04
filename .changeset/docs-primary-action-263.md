---
"@craftorio/front-plan": minor
"@craftorio/shared": patch
---

Documents editor (#263): the toolbar shows one highlighted primary action by the document's state. A draft or proposed document no run is writing is accepted from the screen (Accept intent / Sign off spec / Accept plan, after a confirmation, one local commit, nothing pushed); during a run's edit it is Send to review, at its approval the sign-off's Accept, and an accepted document offers the next stage (Write the spec / Write the plan / Create the issues). A disabled one says why in its tooltip, and the last stage says so. A draft intent no longer starts its writer when opened.
