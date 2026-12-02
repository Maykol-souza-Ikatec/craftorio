@screen-roadmap-items
Feature: The roadmap row's stations say what did not run and what does not apply
  On a roadmap row, a station the run went past without entering looks finished with, and its hover card
  says "not run" with no agents; a station that does not apply to the item (the Security workflow's Secret
  station for a finding that is not a leaked secret) is shown as not applicable from the start, faded, its
  hover card saying "does not apply" with no agents; and a Security item's findings that share a label (two
  advisories of the same package version) are one line with their count, never two identical lines (#168).

  # #168 (b): the Secret station (workflows/security.yaml's Secret group: rotation_gate, history_gate,
  # rewrite_history) only runs for inputs.kind == 'secret'. Both items are planned, so nothing has run: the
  # dependency item's Secret station is not applicable from the start (class st-na), the secret item's shows as
  # usual with the agents the workflow gives it. The hover card is the station's role="tooltip"; each agent in
  # it is a data-testid="roadmap-station-agent".
  @issue-168
  Scenario: A Security dependency item's Secret station is shown as not applicable, with no agents
    Given the app is open
    And the roadmap has a planned Security item "Upgrade the vulnerable lodash" for a "dependency" finding
    And the roadmap has a planned Security item "Remove the leaked API key" for a "secret" finding
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the "Secret" station of the roadmap item "Upgrade the vulnerable lodash" is shown as not applicable
    And the hover card of the "Secret" station of the roadmap item "Upgrade the vulnerable lodash" says "does not apply" and shows no agents
    And the "Secret" station of the roadmap item "Remove the leaked API key" is not shown as not applicable
    And the hover card of the "Secret" station of the roadmap item "Remove the leaked API key" shows its agents and does not say "does not apply"

  # #168 (a): a finished Fix run (workflows/fix.yaml) went Develop → Validate and merged, never entering Review:
  # the Review station is "skipped" (finished with, not to do), its hover card says "not run" and shows none of
  # the agents the workflow would give it; the Develop station it did run still shows who worked there.
  # A done item is listed under All.
  @issue-168
  Scenario: A station the run went past without entering says "not run" in its hover card, with no agents
    Given the app is open
    And the roadmap has a done Fix item "Crash when a stage is empty" whose run never entered the "Review" station
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I switch the roadmap to "All"
    Then the "Review" station of the roadmap item "Crash when a stage is empty" is shown as not run
    And the hover card of the "Review" station of the roadmap item "Crash when a stage is empty" says "not run" and shows no agents
    And the hover card of the "Develop" station of the roadmap item "Crash when a stage is empty" shows its agents and does not say "not run"

  # #168 (c): two advisories of the same package version carry the same label: one line that tells them apart or
  # counts them ("lodash 4.17.20 ×2", "lodash 4.17.20 · 2 advisories"), never two identical lines.
  @issue-168
  Scenario: Findings sharing a label are shown once, with their count
    Given the app is open
    And the roadmap has a planned Security item "Upgrade lodash and axios" fixing these findings:
      | finding        | times |
      | lodash 4.17.20 | 2     |
      | axios 0.21.1   | 1     |
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Upgrade lodash and axios" shows 2 finding lines
    And the roadmap item "Upgrade lodash and axios" shows the finding "lodash 4.17.20" on one line counting 2
    And the roadmap item "Upgrade lodash and axios" shows no two identical finding lines

  # #209: a station's round counts the times the run entered it, not the times a step of no group split its
  # steps. The run (of a workflow the workspace does not have: drawn from its recorded groups, where rule_check is
  # in no group and secret_scan is in Develop) went develop → rule_check → secret_scan → code_review and is back
  # at develop: its second time in Develop, "Round 2" on the station's pill (pt-BR "Rodada 2"), never "Round 3".
  @issue-209
  Scenario: A run back in Develop after a check of no group says "Round 2" on the roadmap
    Given the app is open
    And the roadmap has a running item "Saving a draft loses its title" whose run took the steps "develop, rule_check, secret_scan, code_review, develop" with "rule_check" in no group
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the "Develop" station of the roadmap item "Saving a draft loses its title" says "Round 2" and not "Round 3"

  # #209: the Run screen's progress row reads the same stations: its Develop station's round is 2 too.
  @issue-209
  Scenario: The Run screen's Develop station says round 2 for the same run
    Given the app is open
    And the roadmap has a running item "Saving a draft loses its title" whose run took the steps "develop, rule_check, secret_scan, code_review, develop" with "rule_check" in no group
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the run from the "Develop" station of the roadmap item "Saving a draft loses its title"
    Then the Run screen's "Develop" station says "round 2" and not "round 3"
