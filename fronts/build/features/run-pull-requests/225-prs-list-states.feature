@screen-run-pull-requests
Feature: The PRs screen lists merged and closed pull requests too, with filters and counts
  The PRs screen (once a lab "Preview" tab, the PRs screen itself for everyone since #231) reads the
  project's pull requests from the platform, never sample data. Its Open, Merged and Closed tabs each say
  how many pull requests they hold; a merged pull request says who merged it and when. A search by text
  narrows the list, and a search that matches nothing says so. The Open tab groups the pull requests by
  what they need (#812's scenarios, pulls.feature). The steps still call this screen "the Preview".

  # Budget raise (#228, e2e-suites.json, suite run-pull-requests):
  # - scenarios 15 -> 16: "Without write access, publishing a review says so..." is a new path (it starts
  #   from a pull request the token cannot write to); no existing scenario starts there.
  # - stepDefinitions 92 -> 108 (+16, on top of #227's 85 -> 92): 15 new phrases for review threads, reply, resolve, the review draft,
  #   publishing, sending to the agents and the permission refusal (no existing phrase says any of them),
  #   plus `I reload the app` (app.steps.js), reused but new to this suite. Merges already made: one
  #   `I {word} write access` step for lack/get, one comment step parameterised by its target.

  # What these scenarios stand on (#225), on top of #812's (pulls.feature):
  # - #231: opening "PRs" shows this screen at once (no "Preview" tab, data-testid pulls-tab-preview, any more),
  #   whatever the Simulation and Developer modes (the demo workspace has both on, features/support/app.js).
  # - The platform's pull requests are the E2E PR file's `pulls` (CRAFTORIO_E2E_PR_FILE), in gh's
  #   `pr view --json` vocabulary: state OPEN / MERGED / CLOSED; a merged one has mergedAt and
  #   mergedBy { login }, a closed one closedAt.
  # - For the developer: the E2E launch's fake platform (features/support/electron-main.js) answers
  #   `gh pr list` by its `--state` flag as gh does: none or `open` the OPEN pulls (today's answer), `merged` the MERGED ones, `closed` the CLOSED ones, `all` every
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

  # #228: a pull request's review threads and the review draft (the Conversation and Review parts from the engine).
  # - "these review threads" writes, on that pull request in the PR file, gh's GraphQL reviewThreads (id, isResolved,
  #   path, line, comments.nodes with author, body, url, createdAt) and e2ePermissions (each author: write); a thread
  #   "answered in round" n has the run's reply (by e2e-owner, after the round's "fixed") and is in that round's pr.fix
  #   events (ids, requests) of the run that opened the pull request. A thread's file the pull request does not change
  #   yet (#227's CHANGES) is added as a changed file of 40 added lines: the pull's `files` (gh pr view --json files)
  #   and `e2eFiles` (the REST pulls/<n>/files answer with patch); #301's and #302's files stay #227's.
  # - In the first scenario, the #228 checks come after #227's: opening #301's details again from the list brings
  #   back the Conversation and all the changes (no chosen commit).
  # - "I lack write access" sets the pull's e2eWriteError (gh's "HTTP 403: Resource not accessible by personal access
  #   token …"); "I get write access" takes it away.
  # - For the developer, the fake platform (features/support/electron-main.js) has to, in a file of several pull
  #   requests ({ pulls }):
  #   1. answer the review threads' query (`gh api graphql` with reviewThreads, `-F n=<number>` or the PR's URL) from
  #      that pull's reviewThreads, and its changed files (`gh api repos/<o>/<r>/pulls/<n>/files` from e2eFiles,
  #      `gh pr view <n> --json files` from files, or `gh pr diff <n>` built from the patches);
  #   2. record a reply (addPullRequestReviewThreadReply) as today ({ action: 'reply', thread }), adding it to that
  #      pull's thread; record a resolution (resolveReviewThread) as { action: 'resolve', number, thread } and set
  #      that thread's isResolved; record a review (`gh api repos/<o>/<r>/pulls/<n>/reviews` POST, or GraphQL
  #      addPullRequestReview) as { action: 'review', number, event: COMMENT | APPROVE | REQUEST_CHANGES, comments:
  #      [{ path, line, body }] };
  #   3. refuse each of them, recording nothing, while the pull has e2eWriteError (its message, as gh's exit 1).
  # - The review draft is kept by the app (not the page): it survives a reload of the window.
  # - #301's run is finished (no live run to resume), so its agents' comment stays in the draft here; sending a draft
  #   to the agents is in run-pr-fix-811.feature, on a live run's pull request.

  # #229: a pull request's Checks tab (Developer mode's Preview): the checks of its head with their status, duration and
  # link to the platform; a failed check's last log lines read in the app, Rerun, and "Open a fix run" on a pull request
  # no run opened.
  # - "these checks" writes, on that pull request in the PR file, gh's statusCheckRollup (`gh pr view --json
  #   statusCheckRollup`: CheckRun name, workflowName CI, status, conclusion, startedAt, completedAt (the duration),
  #   detailsUrl <repo>/actions/runs/<run>/job/<job>, databaseId <job>) and each check's whole log (400 lines) as its
  #   e2eLog; a failed check's log ends with its error line, "1 problem (1 error, 0 warnings)" and "##[error]Process
  #   completed with exit code 1.". The first line ("e2e229 log line 1: Set up job <check>") is not among the last lines.
  # - In the first scenario #301's checks all passed (as its head commit's CI in the Commits tab).
  # - For the developer, the fake platform (features/support/electron-main.js, outside the tests' paths) has to, in a file
  #   of several pull requests ({ pulls }):
  #   1. answer the checks of a pull request from that pull's statusCheckRollup (gh pr view --json statusCheckRollup, as
  #      today; `gh pr checks <n> --json name,state,bucket,startedAt,completedAt,link` built from it; and REST
  #      commits/<head sha>/check-runs from it when the pull has one, instead of the single "CI" run of e2eCi);
  #   2. answer a check's log from its e2eLog: `gh run view <run> --job <job> --log` / `--log-failed`, or `gh api
  #      repos/<o>/<r>/actions/jobs/<job>/logs` (the run and job ids are in its detailsUrl and databaseId);
  #   3. record a rerun (`gh run rerun <run> --job <job>` / `--failed`, or `gh api -X POST repos/<o>/<r>/actions/jobs/<job>/rerun`
  #      or `…/check-runs/<id>/rerequest`) as { action: 'rerun', number, check: <name> } in prActions and set that check to
  #      status QUEUED, conclusion null, completedAt null in the file (the next read says "running").
  # - "Open a fix run" starts a run whose workflow.started event names the pull request's head branch (in its inputs) and
  #   opens that run in the app (the Run screen's run-screen-id); it never merges the pull request by itself.
  #
  # Budget raise (#229, e2e-suites.json, suite run-pull-requests):
  # - scenarios 16 -> 17: "On a pull request no run opened, a failed check ..." is a new path: no scenario starts from a
  #   pull request with a failed check (the first scenario's #302 has no run, but its checks pass and starting a run there
  #   would leave the Preview the rest of that scenario walks).
  # - stepDefinitions 108 -> 114 (+6): the checks seeded, the checks read, a check's button (one step for "Log" and
  #   "Rerun"), its log, the rerun's result and the run started on the branch; no existing phrase says any of them.
  #   Reused: `I choose {string} in the pull request's details` (the Checks tab and "Open a fix run", its name pattern now
  #   allowing the tab's "<passed>/<total>" badge) and `the details show no run`.
  #
  # #421: a pull request a person opened that Craftorio reviewed shows Craftorio's review in its details (pull-craftorio-review):
  # its status, its score against the owner's threshold and its cost against its budget; a pull request a run opened shows none.
  # - "Craftorio reviewed the pull request" writes, on that pull request in the PR file, craftorioReview { status: approved |
  #   changes_requested | running, score, threshold, costUsd, budgetUsd }; the fake platform answers `gh pr list` / `gh pr view`
  #   with the whole record, so the pull item carries it. Here maria's #302 (no run) was reviewed; #301 (its run) was not.
  # Budget raise (#421, e2e-suites.json, suite run-pull-requests): stepDefinitions 120 -> 123 (+3): Craftorio's review seeded,
  # its block read, and its absence read; no existing phrase seeds or reads a Craftorio review. Scenarios unchanged (19): this
  # scenario already opens a person's pull request (#302) and a run's (#301).
  @issue-225 @issue-226 @issue-227 @issue-228 @issue-229 @issue-231 @issue-421
  Scenario: The Preview counts the open, merged and closed pull requests, a merged one says who merged it and when, and a pull request's details show its run or Craftorio's review, its timeline, its files and commits, its checks, its review threads and review draft, or why it cannot be read
    Given the app is open with these pull requests on the platform:
      | number | title                             | author    | state  | by        | hours ago | labels     | run | read error                                                           |
      | 301    | Add a /health endpoint            | e2e-owner | open   |           |           | enhancement | yes |                                                                      |
      | 302    | Paginate the orders list          | maria     | open   |           |           |             |     |                                                                      |
      | 303    | Rate limit the login              | e2e-owner | merged | ana       | 3         |             |     | HTTP 404: Could not resolve to a PullRequest with the number of 303. |
      | 304    | Spike: isolate runs in containers | e2e-owner | closed | e2e-owner | 30        |             |     |                                                                      |
    And the pull request #301 on the platform has these review threads:
      | file          | line | author | comment                              | resolved | answered in round |
      | src/health.js | 12   | ana    | Return 503 when the database is down | no       | 1                 |
      | src/health.js | 20   | maria  | Log why the check failed             | yes      |                   |
      | src/health.js | 30   | ana    | Name the timeout constant            | no       |                   |
    And the pull request #301 on the platform has these checks:
      | check      | status | duration |
      | unit-tests | passed | 2 min    |
      | lint       | passed | 40 s     |
    And Craftorio reviewed the pull request #302 as "approved" with score 82 of 70, costing "$0.40" of "$2.00"
    When I open "PRs" in the sidebar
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
    And the details show no Craftorio review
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
    When I choose "Checks" in the pull request's details
    Then the details' checks read, each linking to the platform:
      | check      | status | duration | rerun |
      | unit-tests | passed | 2 min    | no    |
      | lint       | passed | 40 s     | no    |
    When I open the details of the pull request #301 in the Preview
    Then the details show the review threads, the resolved ones collapsed:
      | file          | line | author | comment                              | state    | agent's answer |
      | src/health.js | 12   | ana    | Return 503 when the database is down | open     | round 1        |
      | src/health.js | 20   | maria  | Log why the check failed             | resolved |                |
      | src/health.js | 30   | ana    | Name the timeout constant            | open     |                |
    When I reply "Renamed it HEALTH_TIMEOUT_MS" on the thread of "ana" on "src/health.js" line 30
    Then the thread of "ana" on "src/health.js" line 30 shows my reply "Renamed it HEALTH_TIMEOUT_MS", posted on the platform once
    When I resolve the thread of "ana" on "src/health.js" line 30
    Then the thread of "ana" on "src/health.js" line 30 is collapsed as resolved, resolved on the platform once
    When I open the review of the pull request
    And I comment on "src/health.js" line 14 for "GitHub": "Use the shared logger here"
    And I comment on "src/health.js" line 16 for "the agents": "Cover the 503 answer with a test"
    Then the review draft holds 2 comments
    When I reload the app
    And I open "PRs" in the sidebar
    And I open the details of the pull request #301 in the Preview
    And I open the review of the pull request
    Then the review draft holds 2 comments
    # #481: #301 is e2e-owner's own pull request (a run's, opened with the owner's account): since #317 the
    # review form draws Approve and Request changes disabled there (GitHub refuses them), so the verdict is Comment
    When I publish the review on GitHub as "Comment"
    Then the platform received one review of the pull request #301 as "Comment", with only the comment on "src/health.js" line 14
    And the review draft holds 1 comment
    When I open the details of the pull request #302 in the Preview
    Then the details show no run
    And the details show Craftorio's review "approved", score 82 of 70, costing "$0.40" of "$2.00"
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
    And I open the Preview's "Open" tab
    And I open the details of the pull request #301 in the Preview
    And I choose "Files changed" in the pull request's details
    Then the details' files read:
      | file                        | viewed |
      | src/app.js                  | yes    |
      | src/health.js               | no     |
      | test/health.test.js         | no     |
      | fixtures/health-report.json | no     |

  @issue-228
  Scenario: Without write access, publishing a review says so and keeps the draft, and once allowed the retry posts the review only once
    Given the app is open with these pull requests on the platform:
      | number | title                    | author | state |
      | 302    | Paginate the orders list | maria  | open  |
    And the pull request #302 on the platform has these review threads:
      | file          | line | author | comment                  | resolved | answered in round |
      | src/orders.js | 8    | ana    | Keep the page size at 50 | no       |                   |
    And I lack write access to the pull request #302 on the platform
    When I open "PRs" in the sidebar
    And I open the details of the pull request #302 in the Preview
    And I open the review of the pull request
    And I comment on "src/orders.js" line 12 for "GitHub": "Return the next cursor too"
    And I publish the review on GitHub as "Approve"
    Then the review says it could not be published: "Resource not accessible by personal access token"
    And the review draft holds 1 comment
    When I get write access to the pull request #302 on the platform
    And I publish the review on GitHub as "Approve"
    Then the platform received one review of the pull request #302 as "Approve", with only the comment on "src/orders.js" line 12
    And the review draft holds 0 comments

  @issue-229
  Scenario: On a pull request no run opened, a failed check shows the end of its log, Rerun runs it again, and Open a fix run starts a run on the pull request's branch
    Given the app is open with these pull requests on the platform:
      | number | title                              | author          | state | head                                   |
      | 321    | Bump express from 4.18.2 to 4.19.2 | dependabot[bot] | open  | dependabot/npm_and_yarn/express-4.19.2 |
    And the pull request #321 on the platform has these checks:
      | check      | status | duration | error                                                                    |
      | unit-tests | passed | 50 s     |                                                                          |
      | lint       | failed | 30 s     | src/app.js:8:1 error express.urlencoded() without options is deprecated |
    When I open "PRs" in the sidebar
    And I open the details of the pull request #321 in the Preview
    Then the details show no run
    When I choose "Checks" in the pull request's details
    Then the details' checks read, each linking to the platform:
      | check      | status | duration | rerun |
      | unit-tests | passed | 50 s     | no    |
      | lint       | failed | 30 s     | yes   |
    When I choose "Log" on the check "lint"
    Then the log of the check "lint" shows its last lines, with "src/app.js:8:1 error express.urlencoded() without options is deprecated"
    When I choose "Rerun" on the check "lint"
    Then the check "lint" reads "running", rerun on the platform once
    When I choose "Open a fix run" in the pull request's details
    Then a run started on the branch of the pull request #321 and the app shows it

  @issue-225
  Scenario: A text search narrows the Preview's list and a search that matches nothing says so
    Given the app is open with these pull requests on the platform:
      | number | title                    | author    | state |
      | 311    | Add a /health endpoint   | e2e-owner | open  |
      | 312    | Paginate the orders list | e2e-owner | open  |
      | 313    | Export the orders as CSV | e2e-owner | open  |
    When I open "PRs" in the sidebar
    And I search the Preview for "orders"
    Then the Preview lists only the pull requests #312 and #313
    When I search the Preview for "no such pull request"
    Then the Preview lists no pull request
    And the Preview says no pull request matches

  # #230: the same screen on a GitLab project's merge requests.
  # - Budget raise (e2e-suites.json, suite run-pull-requests): scenarios 17 -> 18 (after #229), this scenario: a GitLab project is a
  #   new starting state (the project's remote, the CLI and the platform's vocabulary all change), so no existing
  #   scenario can carry it. stepDefinitions 114 -> 116 (+2): "the app is open on a GitLab project with these merge
  #   requests:" (the launch differs: the project's remote is moved to GitLab) and "the PRs screen is titled {string}
  #   and speaks of merge requests, never of pull requests" (no phrase checks the screen's wording). Every other step
  #   is reused; "the pull request's details read:" now takes a GitLab row (the link named "GitLab", no "GitHub" one).
  # - The launch: the demo project's remote becomes https://gitlab.com/example/demo-app, so its platform is GitLab and
  #   the screen reads through glab. The requests are the same PR file (CRAFTORIO_E2E_PR_FILE, { pulls }) written in
  #   gh's vocabulary as on GitHub (#225-#228's fields, each url https://gitlab.com/example/demo-app/-/merge_requests/<n>).
  # - For the developer: the fake platform (features/support/electron-main.js, readPrJson / runPrCommand, whose first
  #   argument is the CLI) answers glab's commands from that file, in GitLab's vocabulary:
  #   `glab mr list --repo <url> [--merged | --closed | --all] --output json` (iid, title, web_url, state opened / merged /
  #   closed, author.username, source_branch, target_branch, merged_by.username, merged_at, closed_at, labels,
  #   detailed_merge_status) by the state flag, `glab mr view <n> --output json` the one MR (description, reviewers,
  #   created_at), and the `glab api projects/<id or url-encoded path>/merge_requests/<iid>/…` reads the screen makes:
  #   diffs or changes (new_path, old_path, new_file, deleted_file, diff from e2eFiles' patch), commits (id, title,
  #   author_name, authored_date), a commit's diff and its pipeline status (e2eCi), approvals, and discussions from the
  #   pull's reviewThreads (id, notes [{ author.username, body, created_at, position { new_path, new_line },
  #   resolvable: true, resolved }]); `glab api user` answers { username: 'e2e-owner' }.
  # - What GitLab lacks is said, not faked: a part the screen cannot read on GitLab says so in GitLab's words.
  @issue-230
  Scenario: On a GitLab project the screen speaks of merge requests, counts them by state, and a merge request's details show its run, its changes, its commits and its discussions, a resolved one too
    Given the app is open on a GitLab project with these merge requests:
      | number | title                             | author    | state  | by        | hours ago | labels      | run |
      | 301    | Add a /health endpoint            | e2e-owner | open   |           |           | enhancement | yes |
      | 302    | Paginate the orders list          | maria     | open   |           |           |             |     |
      | 303    | Rate limit the login              | e2e-owner | merged | ana       | 3         |             |     |
      | 304    | Spike: isolate runs in containers | e2e-owner | closed | e2e-owner | 30        |             |     |
    And the pull request #301 on the platform has these review threads:
      | file          | line | author | comment                              | resolved | answered in round |
      | src/health.js | 12   | ana    | Return 503 when the database is down | no       | 1                 |
      | src/health.js | 20   | maria  | Log why the check failed             | yes      |                   |
    When I open "MRs" in the sidebar
    Then the PRs screen is titled "MRs" and speaks of merge requests, never of pull requests
    And the Preview's state tabs read:
      | state  | count |
      | Open   | 2     |
      | Merged | 1     |
      | Closed | 1     |
    And the Preview lists only the pull requests #301 and #302
    And the PRs screen is titled "MRs" and speaks of merge requests, never of pull requests
    When I open the details of the pull request #301 in the Preview
    Then the pull request's details read:
      | title     | Add a /health endpoint                                     |
      | body      | Closes #3301.                                              |
      | labels    | enhancement                                                |
      | reviewers | ana                                                        |
      | GitLab    | https://gitlab.com/example/demo-app/-/merge_requests/301   |
    And the details show the run that opened the pull request, workflow "Feature" for the issue #3301, 1 of 5 fix rounds used, and its gates:
      | gate            | status   | by        |
      | developer check | approved | e2e-owner |
    And the details show the review threads, the resolved ones collapsed:
      | file          | line | author | comment                              | state    | agent's answer |
      | src/health.js | 12   | ana    | Return 503 when the database is down | open     | round 1        |
      | src/health.js | 20   | maria  | Log why the check failed             | resolved |                |
    And the PRs screen is titled "MRs" and speaks of merge requests, never of pull requests
    When I choose "Files changed" in the pull request's details
    Then the details' files read:
      | file                        | status   | additions | deletions |
      | src/app.js                  | modified | 3         | 1         |
      | src/health.js               | added    | 24        | 0         |
      | test/health.test.js         | added    | 40        | 0         |
      | fixtures/health-report.json | added    | 1200      | 0         |
    When I open the file "src/app.js" in the details
    Then the diff of "src/app.js" shows these lines:
      | line | change  | text                                |
      | 3    | added   | const health = require('./health'); |
      | 6    | removed | app.listen(3000);                   |
    When I choose "Commits" in the pull request's details
    Then the details' commits read:
      | message                               | author    | hours ago | CI     |
      | Add the /health endpoint              | e2e-owner | 4         | passed |
      | Test the /health endpoint             | e2e-owner | 4         | failed |
      | Answer 503 while the database is down | e2e-owner | 3         | passed |
    When I open the Preview's "Merged" tab
    Then the Preview lists only the pull request #303
    And the pull request #303 in the Preview says it was merged by "ana" 3 hours ago
