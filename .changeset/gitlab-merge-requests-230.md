---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/front-build": minor
"@craftorio/shared": minor
---

The PRs screen works on GitLab projects too (#230): merge requests listed by state with their counts, the detail with its run, timeline, changes, commits and discussions (resolved ones too), reply / resolve / comment / approve, the review draft published on GitLab, merge and close, the MR's pipeline jobs as its checks (a failed job's log from its trace, Rerun retries the job, "Open a fix run" on the MR's branch), all through glab; the screen says MR / merge request and links to GitLab. What GitLab lacks is said, not faked: "request changes" answers that GitLab has no such review, and "since my review" stays empty.
