---
"@craftorio/engine": minor
"@craftorio/front-build": minor
"@craftorio/shared": minor
"@craftorio/ui-kit": minor
---

The Refactor workflow has a contract kind (#495): `keep` (default, no test may change), `move` (test files may move to a path the suite runs and update their require/import paths; the suite checks the test file count and the tests run are the same as at the pinned tests' commit) or `change` (the test writer migrates the callers' tests along the issue's old → new contract map after the developer). Set it on the run or label the issue `refactor:move` / `refactor:change`; the run screen shows it.
