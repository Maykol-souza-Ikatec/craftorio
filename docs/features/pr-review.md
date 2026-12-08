---
order: 173.3
---

<!-- section:workflows -->
## PR review (`workflows/pr-review.yaml`)

Code & Build (#421). Reviews the pull requests people open (not the factory's runs, not bots, not drafts) with
the same reviewers as the runs. On a project with `pr_review: { enabled: true }` in `.craftorio/project.yaml`
(Project Settings win), the PR watcher starts one run per new head commit, never on every poll: code review (the
code reviewer: a score from 0 to 100, notes pinned to files and lines, and a check that the PR follows the
template: a linked issue, tests, screenshots for screens) → UI review (only when screens or stylesheets changed:
the UI Reviewer against the linked issue's design frames, #361). The result is posted on the PR: a GitHub review
with the score, the notes as line comments and APPROVE / REQUEST_CHANGES per `threshold` (default 80), or GitLab
MR discussions with an approval above it. `budget_usd` (default US$ 2) is each review's cost limit. It never
merges and never pushes; the PRs screen shows the review's status, score and cost.
