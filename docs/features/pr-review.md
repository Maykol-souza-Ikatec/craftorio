---
order: 173.3
---

<!-- section:workflows -->
## PR review (`workflows/pr-review.yaml`)

Code & Build (#421). Reviews the pull requests people open (not the factory's runs, not bots, not drafts) with
the same reviewers as the runs. On a project with `pr_review: { enabled: true }` in `.craftorio/project.yaml`
(for now only there: no Project Settings control yet; a project's own `prReview` record wins), the PR watcher
starts one run per new head commit, never on every poll: code review (the code reviewer, on the PR's head commit:
a score from 0 to 100, notes pinned to files and lines, and the language of the code, the commits and the PR's
text, #420) → UI review (only when the PR's files, as the platform lists them, change screens or stylesheets,
never only its tests; the project's `ui_folders` when set: the UI Reviewer against the linked issue's design
frames, #361, downloaded into the run's `evidence/mockups/`). The template's linked issue, tests and screenshots
are checked without a model. The result is posted on the PR: a GitHub review with the score, the notes as line
comments (a note on a line the diff does not show goes to the body) and APPROVE / REQUEST_CHANGES per `threshold`
(default 80), posted again once as a plain comment when GitHub refuses it (approving one's own PR); or GitLab MR
discussions with an approval above it. A failed post is tried again on the next minutes, then the review shows
failed. `budget_usd` (default US$ 2) is each review's cost limit, checked between steps like every run's limit
(a step that has started finishes). It never merges and never pushes; the PRs screen shows the review's status, score and cost.
