---
"@craftorio/engine": patch
"@craftorio/shared": patch
---

Resolve conflicts no longer stalls a run on a shared test file (#252): a protected test file the developer resolves with lines neither side has goes back in conflict to the test writer instead of being refused, the hand-over budget counts each replayed commit (`visits_per`), and a failed or abandoned resolution aborts its rebase so a Retry starts clean.
