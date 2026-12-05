---
"@craftorio/engine": patch
"@craftorio/shared": patch
---

sdlc-record works in a documents repository whose documents write their own stage as `doc_stage:` (#299): DocModel's lint accepts `doc_stage` (one of plan, design, build, test, deploy, maintain) instead of `stage`, a `test.md` created there from the skeleton uses `doc_stage: test`, and a lint problem ends the run failed with "Nothing recorded: …" and each problem, instead of "No transition matched".
