@screen-reports-and-analyses
Feature: A report's result opens in a full-screen modal over the Reports tab
  In a project's Reports tab, "Open result" on a report card and a History entry's "Open" show the
  saved result in a full-screen dialog (named after the report, with its date and Close) instead of
  under the cards (#139). The result stays in the sandboxed frame with no network. Close, Esc and a
  click on the backdrop close the dialog, the focus goes back to the button that opened it, and the
  Reports tab under it is as it was (an open History stays open). The app runs in simulation: running
  a report saves a simulated result at no cost, so each scenario runs "churn-complexity" first on the
  seeded "billing-service" project (fronts/analyser/features/steps/architecture.steps.js).

  # journey (#220): a seed's first run, its result in the dialog, then Esc
  # not merged with the History scenario below nor with "Making a seed a tool" in seeds.feature (#220): "first
  # run" and "Never run" read a seed that has never run, and moving the seeds.feature scenario across files
  # changes another suite file; left for a later pass
  @issue-139 @issue-360
  Scenario: A seed's first run opens its result in a full-screen dialog, and Esc closes it
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Reports" project tab
    Then the Seeds section lists the seed "churn-complexity" as "Never run"
    When I run the seed "churn-complexity"
    Then the status of the seed "churn-complexity" no longer says "Never run"
    When I open the result of the seed "churn-complexity"
    Then the result of "churn-complexity" opens in a full-screen dialog over the Reports tab
    And the result dialog shows the report's date and a Close button
    And the result dialog holds the result in its sandboxed frame, not under the report cards
    And the seed result is shown in a sandboxed frame
    When I press Escape
    Then no result dialog is open
    And the focus is back on "Open result" of the report "churn-complexity"
    And the project tab "Reports" is selected

  @issue-139
  Scenario: A History entry's Open shows that run in the dialog, and Close leaves the History open
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Reports" project tab
    And I run the seed "churn-complexity"
    Then the status of the seed "churn-complexity" no longer says "Never run"
    When I open the History of the report "churn-complexity"
    And I open the first run in the History of the report "churn-complexity"
    Then the result of "churn-complexity" opens in a full-screen dialog over the Reports tab
    When I close the result dialog
    Then no result dialog is open
    And the History of the report "churn-complexity" is still open
    And the focus is back on the first run's Open in the History of the report "churn-complexity"
