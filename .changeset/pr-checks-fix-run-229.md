---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/front-build": minor
"@craftorio/shared": patch
---

The PRs screen's Preview shows a pull request's checks (#229): status, duration and a link to the platform, a failed check's last log lines, Rerun (`pulls:rerunCheck`) and, on an open pull request no run opened, "Open a fix run" (`pulls:fixRun`: the project's Fix workflow on the pull request's branch, Remote mode, never merged by itself; refused on a fork's pull request).
