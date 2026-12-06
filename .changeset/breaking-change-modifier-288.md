---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/front-build": minor
"@craftorio/ui-kit": minor
---

A breaking change is a modifier of any workflow that can carry it (#288): mark an issue "Breaking change" when you create it (or the Product Owner marks it at triage) and the Backlog and roadmap show a breaking badge. The feature, fix, refactor, deps and CI workflows then write migration notes (with deprecations and docs), commit with `!` and a `BREAKING CHANGE:` footer, and always stop at a human gate showing the notes before they merge; the release suggestion becomes major.
