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

  @issue-225
  Scenario: The Preview counts the open, merged and closed pull requests and a merged one says who merged it and when
    Given the app is open with these pull requests on the platform:
      | number | title                             | author    | state  | by        | hours ago |
      | 301    | Add a /health endpoint            | e2e-owner | open   |           |           |
      | 302    | Paginate the orders list          | e2e-owner | open   |           |           |
      | 303    | Rate limit the login              | e2e-owner | merged | ana       | 3         |
      | 304    | Spike: isolate runs in containers | e2e-owner | closed | e2e-owner | 30        |
    When I open "PRs" in the sidebar
    And I open the PRs screen's Preview tab
    Then the Preview's state tabs read:
      | state  | count |
      | Open   | 2     |
      | Merged | 1     |
      | Closed | 1     |
    And the Preview lists only the pull requests #301 and #302
    When I open the Preview's "Merged" tab
    Then the Preview lists only the pull request #303
    And the pull request #303 in the Preview says it was merged by "ana" 3 hours ago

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
