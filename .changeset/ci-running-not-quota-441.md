---
"@craftorio/engine": patch
---

A CI with a job still running no longer reads as an exhausted Actions quota (#441): the run keeps waiting until every job completed, and "quota exhausted" is reported only when no check started at all on a private repository whose owner's included minutes are used up (never on a public repository, where Actions minutes are free).
