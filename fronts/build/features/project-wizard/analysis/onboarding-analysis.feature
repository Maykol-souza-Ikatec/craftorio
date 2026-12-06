@screen-project-wizard-analysis
Feature: Project wizard › Analysis: what the analyses cost, their jobs, their failures and the city plan
  A new-project wizard (Start, Repository, Analysis & workflows, Review) imports a GitHub or GitLab
  repository: it checks the access before it clones, says what went wrong and what to do next when
  something fails, shows what the analysis costs before anything is spent, and lets the owner skip
  it. While the wizard is open the import's progress shows inside it and the progress tray is hidden
  (#724); once the wizard closes the tray follows the imports still running or failed.

  # A local git repository (a file:// URL in the scratch folder) stands for a reachable one: the
  # access check (git ls-remote) and the clone work on it without network or credentials.
  # #641 (the cost before anything starts, then later) runs in "Leaving the analysis for later" below.

  # #725: step 3's right column "Suggested workflows" starts with two choices, Analyze the repository or
  # Define manually; no workflow row before one is chosen. The footer's Continue to the review works at
  # any point of the step (the left column's "Analyze and continue" is gone). The simulated ways of working
  # analysis is kept running (an E2E hook of the simulated onboarding, see onboarding.steps.js) so the
  # analyzing look stays on screen for its baseline (@visual: the screenshot lane). #781: the notice with its
  # spinner became the analysis phases, one activity line each.
  # The baseline onboarding-analysis-analyzing.png (dropped 2026-12-03) pictured the overlay activity lines that #140
  # removed: the overlay is empty now, the progress is the bar and the jobs above; the step before checks it.
  @issue-725
  Scenario: Analyzing the repository hides the waiting workflows under the analyzing overlay, and Continue unlocks once the analysis is asked for
    Given the app is open while the "ways of working" analysis keeps running
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "analyzing-725"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard's suggested workflows offer "Analyze with AI" and "Define manually" and no workflow yet
    And the wizard does not let me continue before the workflows are defined
    When I choose "Analyze with AI" in the wizard's suggested workflows
    Then the wizard's suggested workflows wait, not shown, under the analyzing overlay, with no spinner
    And the wizard lets me continue to the review

  # #286: extended. The repository is tagged v1.0.0-rc.1 and v1.0.0 before the import: its release process is read
  # as release candidates then stable (rc-stable), shown on the step, and the "release" workflow starts on that flow,
  # still editable.
  @issue-725 @issue-286
  Scenario: Defining the workflows manually shows them ready to change at once, the release flow read from the tags, and Continue becomes available
    Given the app is open
    And a local git repository with some code is ready to import
    And the repository is tagged "v1.0.0-rc.1" and "v1.0.0"
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "manual-725"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    When I choose "Define manually" in the wizard's suggested workflows
    Then the wizard's suggested workflows are not dimmed
    And I can change the suggested "feature" workflow
    And I can change the suggested "fix" workflow
    And I can change the suggested "release" workflow
    And I can change the suggested "ci" workflow
    And the wizard shows the detected release process "Release candidate · then stable"
    And the suggested "release" workflow has "Release candidate · then stable" picked
    And the wizard lets me continue to the review

  # Analyze the repository starts the analysis (the paid project map included; #730: no refactor ranking);
  # the simulated project map is made to fail (an E2E hook, see onboarding.steps.js). Its row says why and
  # retries that job only; nothing offers to analyze everything again. It throws "The simulated projectMap
  # failed (e2e).", and the analysis terminal stays open on that line (#140).
  @issue-725 @issue-730 @issue-140
  Scenario: A paid analysis that failed says why and offers to retry it, the terminal stays on the failing line, and Continue stays available
    Given the app is open where the "project map" analysis fails
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "failed-725"
    And I go to the next step of the wizard
    And I choose "Analyze with AI" in the wizard's suggested workflows
    Then the wizard's "project map" analysis says why it failed and offers to retry it
    And the wizard's analysis terminal stays open on the line "The simulated projectMap failed (e2e)."
    And the wizard's "project map" analysis shows no amount
    And the wizard lets me continue to the review
    And the wizard does not offer to analyze everything again

  # #731: the analysis's "City and architecture" job (the project map) draws the city plan, then runs the
  # Oracle. Once it is done the project's City is grouped by the plan's districts, never "No city plan yet",
  # and "Analyze again" (#782: "Analyze this project" only for a stale or moved plan) only refreshes the plan.
  # The review's "Open the city" finishes the wizard and lands on that City. The simulated plan is drawn
  # without a model call (CRAFTORIO_SIMULATION_ONLY=1). It draws the city, so it runs in the @webgl lane (#221).
  @webgl @issue-731
  Scenario: Open the city after the analysis lands on the project's City drawn from its plan, and Analyze only refreshes it
    Given the app is open
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "city-731"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    Then the progress tray shows the project "city-731" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review shows the project's city and its backlog
    When I open the city from the review
    Then the project wizard closes right away
    And the project page of "city-731" is open
    And the project tab "City" is selected
    And the City tab shows the project city
    And the city is drawn from its plan, with its districts
    And the City tab does not say there is no city plan yet
    And the City tab offers "Analyze again" only as a refresh of the city plan

  # Finishing the wizard, then opening the City tab, shows the plan too; its checks need no WebGL (#730).
  @issue-731 @issue-730
  Scenario: After the onboarding's analysis, the project's City tab already has its city plan
    Given the app is open
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "plan-731"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    Then the progress tray shows the project "plan-731" as analyzed
    When I go to the next step of the wizard
    And I finish the wizard
    Then the project page of "plan-731" is open
    When I open the "City" project tab
    Then the City tab offers "Analyze again" only as a refresh of the city plan
    And the City tab does not say there is no city plan yet
    And the city is drawn from its plan, with its districts

  # The simulated city plan is made to fail (an E2E hook, see onboarding.steps.js): the project map's row
  # says why and retries that job only (#725).
  @issue-731
  Scenario: A city plan that could not be drawn says why on the project map's row and offers to retry it
    Given the app is open where drawing the city plan fails
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "noplan-731"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    Then the wizard's "project map" analysis says why it failed and offers to retry it
    And the wizard's "project map" analysis gives a reason that mentions "city plan"
    And the wizard's "project map" analysis shows no amount
    And the wizard lets me continue to the review

  # #74: an import says what its analyses may cost before they run (the ways of working profile too, when the Oracle
  # may complete it) and what they cost in the review. No model is called: the simulated analyses act as paid ones
  # with these amounts (the E2E hook described in onboarding.steps.js).
  @issue-74
  Scenario: The analysis step shows what the analyses may cost before anything runs, and the review what each analysis cost
    Given the app is open where the "ways of working" analysis costs 0.42 and the "project map" analysis 0.74
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "costs-74"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard's "Analyze with AI" choice says it may cost "$1.16"
    And the wizard's "Analyze with AI" choice does not say "free"
    When I start the analysis in the wizard
    Then the progress tray shows the project "costs-74" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review says the "ways of working" analysis cost "$0.42"
    And the review says the "project map" analysis cost "$0.74"
    And the review says the analyses cost "$1.16" in total

  # #641: the import is done when step 3 opens, and the step says what the analysis may cost before anything
  # starts; #100: "Skip, analyze later" is gone, Define manually then Continue starts no analysis.
  @issue-74 @issue-641
  Scenario: Leaving the analysis for later reaches a review with no cost, the profile's Oracle turn included
    Given the app is open where the "ways of working" analysis costs 0.42 and the "project map" analysis 0.74
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "skip-74"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard has the import of "skip-74" done, its progress no longer shown
    And the wizard says what the analysis may cost before anything starts
    And the wizard offers to start the analysis
    And the wizard's "Analyze with AI" choice says it may cost "$1.16"
    When I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    And the progress tray is not shown
    And the review says "The analyses were skipped: you can start them later."
    And the review shows no analysis cost

  @issue-74
  Scenario: In Português (Brasil), the profile is not "grátis" when the Oracle may complete it, and the review says the total
    Given the app is open where the "ways of working" analysis costs 0.42 and the "project map" analysis 0.74
    And a local git repository with some code is ready to import
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "custos-74"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard's "Analyze with AI" choice says it may cost "US$ 1,16"
    And the wizard's "Analyze with AI" choice does not say "grátis"
    When I start the analysis in the wizard
    Then the progress tray shows the project "custos-74" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review says the analyses cost "US$ 1,16" in total
