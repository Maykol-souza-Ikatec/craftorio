---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/desktop": minor
---

The PRs screen's Preview tab lists open, merged and closed pull requests from the platform (#225): `pulls:list` takes a `state`, filters (author, from a run, CI, review, search) and a `cursor`, and answers with the counts per state, one page of pulls with the contract's fields (`group`, `next`, merged by and when) and a `nextCursor`; the platform's rate limit errors show on the screen.
