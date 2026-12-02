@screen-project-wizard-analysis
Feature: Step 3 of the project wizard follows the analysis in a read-only terminal under its phases
  While the onboarding analysis runs, step 3 (Analysis and workflows) shows, under the list of its phases (Clone,
  Facts, Way of working, City and architecture), a read-only terminal, open by default, that follows the analysis log
  live: the git commands (git clone, git log), the files read, the facts tools, the tools the Oracle calls named in
  the interface language (never a raw id such as "mcp__orchestrator__list_runs"), and each phase's end with its time
  and cost. "Hide terminal" ("Ocultar terminal") collapses it and "View terminal" ("Ver terminal") opens it again. A
  failed phase shows its error and keeps the terminal open on the failing line. The three loose lines of the
  analysis ("Reading the git history", the files, "The Oracle is reading the project") are gone (#140).
  The app's interface is in English in these scenarios.

  # The simulated ways of working analysis is held running (CRAFTORIO_E2E_ONBOARDING_HOLD, see onboarding.steps.js):
  # the local repository's clone (a real git clone of the folder) and its facts have ended, so their lines are in
  # the terminal while the analysis is still running
  @issue-140
  Scenario: While the analysis runs, step 3 shows the analysis terminal open under the phases, with the clone's git command and the phase's end, and no loose lines
    Given the app is open while the "ways of working" analysis keeps running
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "terminal-140"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    When I choose "Analyze with AI" in the wizard's suggested workflows
    Then the wizard's analysis terminal is open under the analysis phases
    And the wizard's analysis terminal shows a "git clone" command line
    And the wizard's analysis terminal shows the end of the "Clone" phase with its time
    And the wizard's analysis terminal shows no raw tool id
    And the wizard no longer shows the loose lines of the analysis
    And the wizard lets me continue to the review

  @issue-140
  Scenario: Hide terminal collapses the analysis terminal and View terminal opens it again
    Given the app is open while the "ways of working" analysis keeps running
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "collapse-140"
    And I go to the next step of the wizard
    And I choose "Analyze with AI" in the wizard's suggested workflows
    Then the wizard's analysis terminal is open under the analysis phases
    When I hide the wizard's analysis terminal
    Then the wizard's analysis terminal is collapsed, with a "View terminal" button
    When I view the wizard's analysis terminal again
    Then the wizard's analysis terminal is open under the analysis phases
    And the wizard's analysis terminal shows a "git clone" command line

  # The simulated project map (the "City and architecture" phase) is made to fail (CRAFTORIO_E2E_ONBOARDING_FAIL,
  # see onboarding.steps.js): it throws "The simulated projectMap failed (e2e)."
  @issue-140
  Scenario: A failed phase shows its error in the analysis terminal, which stays open on the failing line
    Given the app is open where the "project map" analysis fails
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "failed-140"
    And I go to the next step of the wizard
    And I choose "Analyze with AI" in the wizard's suggested workflows
    Then the wizard's "project map" analysis says why it failed and offers to retry it
    And the wizard's analysis terminal stays open on the line "The simulated projectMap failed (e2e)."
    And the wizard lets me continue to the review
