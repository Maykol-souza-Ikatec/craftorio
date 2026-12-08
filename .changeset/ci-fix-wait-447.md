---
"@craftorio/engine": patch
"@craftorio/shared": patch
"@craftorio/front-build": patch
---

After the developer pushes a CI fix, the run waits for the new commit's checks without an agent (no CI pusher or supervisor session while a job still runs), and the PR card and the PRs screen say how many checks still run next to a failed one (#447).
