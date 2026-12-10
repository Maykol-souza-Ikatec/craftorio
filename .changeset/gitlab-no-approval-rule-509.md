---
"@craftorio/engine": patch
---

GitLab CE and GitLab projects with no approval rule (#509): the PR monitor no longer reads an MR nobody approved as "approvals missing", so auto-merge merges it once its pipeline is green.
