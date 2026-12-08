---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/front-build": minor
---

PR review (#421): with `pr_review` on in `.craftorio/project.yaml`, Craftorio reviews each new head commit of a pull request a person opened with its code reviewer (and, when screens changed, the UI Reviewer against the linked issue's frames), posts the score and line notes on the PR (a GitLab MR discussion), approves or requests changes per the project's threshold, never merges, and shows the review's status, score and cost against its budget on the PRs screen.
