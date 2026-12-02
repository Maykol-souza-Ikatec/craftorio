@screen-run-pull-requests
Feature: The PRs screen's Preview lists merged and closed pull requests too, with filters and counts
  The PRs screen's lab Preview tab no longer draws sample data: it reads the project's pull requests
  from the platform. Its Open, Merged and Closed tabs each say how many pull requests they hold; a merged
  pull request says who merged it and when. A search by text narrows the list, and a search that matches
  nothing says so. The default "Pull requests" tab keeps today's groups (#812's scenarios, pulls.feature).

  # What these scenarios stand on (#225), on top of #812's (pulls.feature):
  # - The demo workspace has Simulation mode and Developer mode on (features/support/app.js), so the PRs
  #   screen shows its "Preview" tab (data-testid pulls-tab-preview).
  # - The platform's pull requests are the E2E PR file's `pulls` (CRAFTORIO_E2E_PR_FILE), in gh's
  #   `pr view --json` vocabulary: state OPEN / MERGED / CLOSED; a merged one has mergedAt and
  #   mergedBy { login }, a closed one closedAt.
  # - For the developer: the E2E launch's fake platform (features/support/electron-main.js) answers
  #   `gh pr list` by its `--state` flag as gh does: none or `open` the OPEN pulls (today's answer, so the
  #   "Pull requests" tab is unchanged), `merged` the MERGED ones, `closed` the CLOSED ones, `all` every
  #   one; if the search goes to gh (`--search <text>`), the fake keeps the pulls whose title holds the text.
  #   The tabs' counts are the platform's numbers of open, merged and closed pull requests.

  # #226: a pull request's details (pulls:detail): the header (title, body, labels, reviewers, a GitHub link),
  # the run that opened it (its id, workflow, issue, gates and fix rounds; none for a pull request no run
  # opened) and one timeline of the run's and the pull request's events in time order, each with its actor.
  # - The table's `run` "yes" writes the run of Feature (Remote, Validated) that opened the pull request,
  #   for the issue #(3000 + number): started 5 h ago, its developer_check gate approved by e2e-owner, its
  #   pr_open step giving the pull request, one fix round (pr.fix requested, then fixed) and finished.
  #   The pull request's own events are gh's fields: createdAt (opened, by its author) and reviews
  #   (submittedAt, author): for #301, ana asks for changes before the fix round and approves after it.
  # - `read error`: the fake platform (features/support/electron-main.js, its e2eReadError) fails
  #   `gh pr view <n|url>` of that pull request with the message; the list (`gh pr list`) still holds it.
  #   A detail that reads the PR through `gh api` too must fail there the same way.

  # #227: a pull request's Files changed and Commits tabs (pulls:detail's files, diffs, commits, sinceReview;
  # pulls:files for one commit or one large file; pulls:viewed for the owner's "Viewed" mark, kept by the app).
  # - The signed-in account (the owner) is e2e-owner (`gh api user`).
  # - #301's commits (features/steps/pulls.steps.js, CHANGES), oldest first:
  #   "Add the /health endpoint" (4 h ago, CI passed: src/health.js added, src/app.js +3 -1),
  #   "Test the /health endpoint" (4 h ago, CI failed: test/health.test.js added, fixtures/health-report.json
  #   added, 1200 lines: the large diff, over the 1000-line limit, loaded per file) and "Answer 503 while the database is down" (3 h ago, CI passed, the fix
  #   round's commit: src/health.js +6 -2). e2e-owner never reviewed #301.
  # - #302's commits: "Paginate the orders list" (3 h ago, CI passed: src/orders.js, test/orders.test.js), then
  #   e2e-owner's review (changes requested, 2 h ago, on that commit), then "Read the page size from the settings"
  #   (1 h ago, CI passed: src/orders.js, src/settings.js); ana approves after it.
  # - The details open on all the changes ("All changes"); "Since my review" keeps the commits after the owner's
  #   last review and the files they touch.
  # - For the developer: the fake platform (features/support/electron-main.js) answers, in gh's vocabulary,
  #   `gh pr view` with the pull's `files`, `commits` and `reviews` (each review with commit.oid), and these
  #   `gh api` REST reads of the pull's repository: pulls/<n>/files (filename, status, additions, deletions,
  #   patch), pulls/<n>/commits, pulls/<n>/reviews (commit_id), commits/<sha> (its files with their patch),
  #   commits/<sha>/check-runs, commits/<sha>/status and compare/<base>...<head>. A read through another
  #   command (GraphQL) must be added to the fake by the tests.
  @issue-225 @issue-226 @issue-227
  Scenario: The Preview counts the open, merged and closed pull requests, a merged one says who merged it and when, and a pull request's details show its run, its timeline, its files and commits or why it cannot be read
    Given the app is open with these pull requests on the platform:
      | number | title                             | author    | state  | by        | hours ago | labels     | run | read error                                                           |
      | 301    | Add a /health endpoint            | e2e-owner | open   |           |           | enhancement | yes |                                                                      |
      | 302    | Paginate the orders list          | maria     | open   |           |           |             |     |                                                                      |
      | 303    | Rate limit the login              | e2e-owner | merged | ana       | 3         |             |     | HTTP 404: Could not resolve to a PullRequest with the number of 303. |
      | 304    | Spike: isolate runs in containers | e2e-owner | closed | e2e-owner | 30        |             |     |                                                                      |
    When I open "PRs" in the sidebar
    And I open the PRs screen's Preview tab
    Then the Preview's state tabs read:
      | state  | count |
      | Open   | 2     |
      | Merged | 1     |
      | Closed | 1     |
    And the Preview lists only the pull requests #301 and #302
    When I open the details of the pull request #301 in the Preview
    Then the pull request's details read:
      | title     | Add a /health endpoint                       |
      | body      | Closes #3301.                                |
      | labels    | enhancement                                  |
      | reviewers | ana                                          |
      | GitHub    | https://github.com/example/demo-app/pull/301 |
    And the details show the run that opened the pull request, workflow "Feature" for the issue #3301, 1 of 5 fix rounds used, and its gates:
      | gate            | status   | by        |
      | developer check | approved | e2e-owner |
    And the details' timeline holds, in time order:
      | event       | actor     |
      | run started |           |
      | gate        | e2e-owner |
      | opened      | e2e-owner |
      | review      | ana       |
      | fix round   |           |
      | review      | ana       |
    When I choose "Files changed" in the pull request's details
    Then the details' files read:
      | file                        | status   | additions | deletions | viewed |
      | src/app.js                  | modified | 3         | 1         | no     |
      | src/health.js               | added    | 24        | 0         | no     |
      | test/health.test.js         | added    | 40        | 0         | no     |
      | fixtures/health-report.json | added    | 1200      | 0         | no     |
    When I open the file "src/app.js" in the details
    Then the diff of "src/app.js" shows these lines:
      | line | change  | text                                  |
      | 2    | context | const orders = require('./orders');   |
      | 3    | added   | const health = require('./health');   |
      | 6    | removed | app.listen(3000);                     |
      | 7    | added   | app.use('/health', health);           |
      | 8    | added   | app.listen(process.env.PORT ?? 3000); |
    When I mark the file "src/app.js" as viewed
    And I open the file "fixtures/health-report.json" in the details
    Then the diff of "fixtures/health-report.json" shows these lines:
      | line | change | text           |
      | 1    | added  | [              |
      | 2    | added  | "probe 2",     |
      | 1100 | added  | "probe 1100",  |
      | 1200 | added  | ]              |
    When I choose the commit "Answer 503 while the database is down" in the details
    Then the details' files read:
      | file          | status   | additions | deletions |
      | src/health.js | modified | 6         | 2         |
    When I choose "Commits" in the pull request's details
    Then the details' commits read:
      | message                               | author    | hours ago | CI     |
      | Add the /health endpoint              | e2e-owner | 4         | passed |
      | Test the /health endpoint             | e2e-owner | 4         | failed |
      | Answer 503 while the database is down | e2e-owner | 3         | passed |
    When I open the details of the pull request #302 in the Preview
    Then the details show no run
    And the details' timeline holds, in time order:
      | event  | actor |
      | opened | maria |
      | review | ana   |
    When I choose "Files changed" in the pull request's details
    Then the details' files read:
      | file                | status   | additions | deletions |
      | src/orders.js       | modified | 32        | 6         |
      | src/settings.js     | modified | 5         | 0         |
      | test/orders.test.js | added    | 25        | 0         |
    When I choose "Since my review" in the pull request's details
    Then the details' files read:
      | file            |
      | src/orders.js   |
      | src/settings.js |
    When I choose "Commits" in the pull request's details
    Then the details' commits read:
      | message                              | author | hours ago | CI     |
      | Read the page size from the settings | maria  | 1         | passed |
    When I choose "All changes" in the pull request's details
    Then the details' commits read:
      | message                              | author | hours ago | CI     |
      | Paginate the orders list             | maria  | 3         | passed |
      | Read the page size from the settings | maria  | 1         | passed |
    When I open the Preview's "Merged" tab
    Then the Preview lists only the pull request #303
    And the pull request #303 in the Preview says it was merged by "ana" 3 hours ago
    When I open the details of the pull request #303 in the Preview
    Then the details say the pull request cannot be read: "Could not resolve to a PullRequest with the number of 303"
    When I open "Backlog" in the sidebar
    And I open "PRs" in the sidebar
    And I open the PRs screen's Preview tab
    And I open the Preview's "Open" tab
    And I open the details of the pull request #301 in the Preview
    And I choose "Files changed" in the pull request's details
    Then the details' files read:
      | file                        | viewed |
      | src/app.js                  | yes    |
      | src/health.js               | no     |
      | test/health.test.js         | no     |
      | fixtures/health-report.json | no     |

  @issue-225
  Scenario: A text search narrows the Preview's list and a search that matches nothing says so
    Given the app is open with these pull requests on the platform:
      | number | title                    | author    | state |
      | 311    | Add a /health endpoint   | e2e-owner | open  |
      | 312    | Paginate the orders list | e2e-owner | open  |
      | 313    | Export the orders as CSV | e2e-owner | open  |
    When I open "PRs" in the sidebar
    And I open the PRs screen's Preview tab
    And I search the Preview for "orders"
    Then the Preview lists only the pull requests #312 and #313
    When I search the Preview for "no such pull request"
    Then the Preview lists no pull request
    And the Preview says no pull request matches
