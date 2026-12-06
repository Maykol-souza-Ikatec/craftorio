@screen-roadmap-board
Feature: Assigned issues go to the roadmap, the Backlog has no queue of its own
  The Backlog's Assign dialog adds its issues to the roadmap as one item in a new stage at the end;
  "Run now" starts that stage only. Nothing waits in a plain queue: the Backlog shows no queue bar,
  no "Queue" alert, and the Roadmap no longer offers "Move into the roadmap".

  # The demo roadmap has 5 stages: the issues assigned here land in a new stage 6. The two issues are
  # added to the demo backlog (open, in no roadmap stage) before the Backlog opens.

  @issue-605 @issue-446
  Scenario: Assigning issues with Run now adds them as a new last roadmap stage and starts that stage only
    Given the app is open
    And the backlog has the open issues "Plan me: a dark theme" and "Plan me: export to PDF"
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    And I select the issue "Plan me: a dark theme"
    And I select the issue "Plan me: export to PDF"
    And I open the Assign dialog for the selected issues
    And I tick "Run now" in the Assign dialog
    And I add the issues to the roadmap from the Assign dialog
    # the simulated run of stage 6 can end within a second, and the roadmap's "Planned" filter hides a done item
    And I show all the items of the roadmap
    And I scroll the roadmap down to stage 6
    Then stage 6 is the last stage of the roadmap, with one item holding "Plan me: a dark theme" and "Plan me: export to PDF"
    And stage 6 of the roadmap has started
    And nothing in stage 5 of the roadmap has started

  # #278: an issue's type picks the workflow the Assign dialog opens on (the demo project sets none and has no
  # manifest, so the bundled defaults: docs → write-doc, installed); the owner can still change it for that item.
  # perf's workflow ships since #281, so the scenario removes perf.yaml from the workspace first: its issue then goes on
  # Feature and its roadmap item says which and why. The "Plan me" issues have no type label: they open on Feature as
  # before. Nothing is started (no Run now).
  # Budget (e2e-suites.json, build/roadmap-board): stepDefinitions raised 113 -> 117 for #278: +3 new phrases (typed
  # issues in the backlog, choosing a workflow in the Assign dialog, the item's fallback note: no existing phrase says
  # them) and +1 existing definition this suite did not use yet (the Workflow band names the workflow). Scenarios stay 13.
  # 117 -> 118 for #281: +1 new phrase (a workflow not installed in the workspace: no existing phrase removes one).
  @issue-605 @issue-446 @issue-278
  Scenario: The Backlog shows no queue bar or Queue alert; assigning issues without Run now plans a new last stage, starts nothing, and the Roadmap offers no "Move into the roadmap"
    Given the app is open
    And the workflow "perf" is not installed in the workspace
    And the backlog has the open issues "Plan me: a dark theme" and "Plan me: export to PDF"
    And the backlog has the open issue "Document the export API" of type "docs" and the open issue "Speed up the board" of type "perf"
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    Then the Backlog shows no queue bar
    And the Backlog shows no Queue alert
    When I select the issue "Plan me: a dark theme"
    And I select the issue "Plan me: export to PDF"
    And I open the Assign dialog for the selected issues
    Then the Assign dialog offers "Run now", unticked
    And the Assign dialog has the "Feature" workflow chosen
    When I add the issues to the roadmap from the Assign dialog
    And I scroll the roadmap down to stage 6
    Then stage 6 is the last stage of the roadmap, with one item holding "Plan me: a dark theme" and "Plan me: export to PDF"
    And nothing in stage 6 of the roadmap has started
    And the roadmap bar does not show "stage 6 only"
    And the screen offers no "Move into the roadmap" button
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    And I select the issue "Speed up the board"
    And I open the Assign dialog for the selected issues
    Then the Assign dialog has the "Feature" workflow chosen
    When I add the issues to the roadmap from the Assign dialog
    Then the Workflow band of the roadmap item "Speed up the board" names the workflow "feature"
    And the roadmap item "Speed up the board" says its type "perf" has no installed workflow, so it runs "feature"
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    And I select the issue "Document the export API"
    And I open the Assign dialog for the selected issues
    Then the Assign dialog has the "write-doc" workflow chosen
    When I choose the workflow "Fix" in the Assign dialog
    And I add the issues to the roadmap from the Assign dialog
    Then the Workflow band of the roadmap item "Document the export API" names the workflow "fix"
