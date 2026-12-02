@screen-roadmap-findings
Feature: Roadmap › Findings: a Security row's findings
  The demo project's roadmap (scripts/screenshot.js demoRoadmap): stage 1 "Stability first" is done
  (its run is months old); stage 2 "Tonight" has a running run (#16 "Keyboard focus is lost after
  closing a dialog", in code review for 52 minutes), a run waiting at a gate (#15), a failed run
  (#13 "Run reports"), a start refused before any run (#14 "Workspace safety and recovery") and two
  items done a few hours ago (#9, #12); stages 3 to 5 are planned. Its 10 items all run the
  software-development-local-hero workflow except stage 4 (test-batch) and stage 5
  (software-development).

  # ---- #187: a Security row's findings, folded past 3 lines ------------------------------------------
  # A planned Security item (made up, seeded at the end of the demo roadmap) fixes 21 findings: 8 advisories of
  # brace-expansion 1.1.11, 4 of nanoid 3.3.6, 2 of picomatch 2.3.1 and 7 other packages once each. The repeated
  # labels are one line each with their count, so 10 lines: the row shows 3 of them and "Show more (+7)". The
  # toggle only unfolds the findings; the row's details stay closed.

  @issue-187
  Scenario: A Security row's findings fold past 3 lines and expand and collapse with Show more / Show less
    Given the app is open
    And the roadmap has a planned Security item "Upgrade the vulnerable npm dependencies" fixing these findings:
      | finding                | times |
      | brace-expansion 1.1.11 | 8     |
      | nanoid 3.3.6           | 4     |
      | picomatch 2.3.1        | 2     |
      | minimist 1.2.5         | 1     |
      | axios 0.21.1           | 1     |
      | lodash 4.17.20         | 1     |
      | cookie 0.4.0           | 1     |
      | semver 5.7.1           | 1     |
      | ws 7.4.5               | 1     |
      | tough-cookie 4.1.2     | 1     |
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Upgrade the vulnerable npm dependencies" shows 3 finding lines
    And the roadmap item "Upgrade the vulnerable npm dependencies" shows the finding line "brace-expansion 1.1.11 ×8"
    And the findings of the roadmap item "Upgrade the vulnerable npm dependencies" offer "Show more (+7)"
    When I click "Show more (+7)" in the findings of the roadmap item "Upgrade the vulnerable npm dependencies"
    Then the roadmap item "Upgrade the vulnerable npm dependencies" shows 10 finding lines
    And the roadmap item "Upgrade the vulnerable npm dependencies" shows the finding line "nanoid 3.3.6 ×4"
    And the roadmap item "Upgrade the vulnerable npm dependencies" shows the finding line "tough-cookie 4.1.2"
    And the findings of the roadmap item "Upgrade the vulnerable npm dependencies" offer "Show less"
    And the run details of the roadmap item "Upgrade the vulnerable npm dependencies" stay closed
    When I click "Show less" in the findings of the roadmap item "Upgrade the vulnerable npm dependencies"
    Then the roadmap item "Upgrade the vulnerable npm dependencies" shows 3 finding lines
    And the findings of the roadmap item "Upgrade the vulnerable npm dependencies" offer "Show more (+7)"

  # 3 merged lines (4 findings, one label twice) is not more than 3: all shown, no toggle
  @issue-187
  Scenario: A Security row with 3 finding lines or fewer shows them all and no Show more
    Given the app is open
    And the roadmap has a planned Security item "Upgrade three npm packages" fixing these findings:
      | finding         | times |
      | picomatch 2.3.1 | 2     |
      | minimist 1.2.5  | 1     |
      | axios 0.21.1    | 1     |
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Upgrade three npm packages" shows 3 finding lines
    And the roadmap item "Upgrade three npm packages" shows the finding line "picomatch 2.3.1 ×2"
    And the findings of the roadmap item "Upgrade three npm packages" offer no toggle
