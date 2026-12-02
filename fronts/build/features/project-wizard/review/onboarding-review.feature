@screen-project-wizard-review
Feature: Project wizard › Review: the city, the backlogs, the findings and Finish
  A new-project wizard (Start, Repository, Analysis & workflows, Review) imports a GitHub or GitLab
  repository: it checks the access before it clones, says what went wrong and what to do next when
  something fails, shows what the analysis costs before anything is spent, and lets the owner skip
  it. While the wizard is open the import's progress shows inside it and the progress tray is hidden
  (#724); once the wizard closes the tray follows the imports still running or failed.

  # The simulated analysis (CRAFTORIO_SIMULATION_ONLY=1) maps the sample repository's code without a model
  # call. #730: the review no longer ranks refactors to pick (its findings are filed one by one, see below).
  @issue-642 @issue-730
  Scenario: The review shows the city and the backlogs, and Finish keeps the idea
    Given the app is open
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "review-642"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    Then the progress tray shows the project "review-642" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review shows the project's city and its backlog
    And the review lists the Oracle's findings, each with "Create issue" and "Create issue and prioritize"
    When I type the idea "Export the city as an image" in the review
    And I finish the wizard
    Then the project wizard closes right away
    And the project page of "review-642" is open
    And the project page shows the Next steps card
    # #22: the idea typed in the review is in the Inbox, so the idea step is marked done (no "Open the Inbox");
    # #75: the sample's code is a Node backend (no web framework, no UI folder), so no screenshots step
    And the Next steps card offers "issue with the PO" and "Keep refactoring"
    And the Next steps card shows the first idea as captured
    And the Next steps card shows "release CI" as coming later
    And the Next steps card does not propose investigating screenshots
    When I open "Inbox" in the sidebar
    Then the Inbox lists the idea "Export the city as an image"

  # Another analysis holding the machine's analysis slot keeps this project's project map waiting, so the
  # analysis is still running when Finish is clicked.
  @issue-642
  Scenario: Finish does not wait for an analysis that is still running
    Given the app is open while another analysis holds the machine's analysis slot
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "early-642"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    And I go to the next step of the wizard
    Then the wizard is on its "review" step
    When I finish the wizard
    Then the project wizard closes right away
    And the project page of "early-642" is open
    And the project page shows the Next steps card
    And the progress tray shows the project "early-642" as analyzing

  # #730: the analysis no longer ranks the refactors (no Product Owner job, no "refactor ranking" row); the
  # findings of the Oracle's report are not sent anywhere on their own. The review lists them, each with
  # "Create issue" and "Create issue and prioritize". The simulated Oracle reports the sample repository's top
  # hotspot as a finding (packages/engine/domains/oracle/oracle-architecture.js mockReport).
  @issue-730
  Scenario: The analysis has no refactor ranking row, and the review lists the Oracle's findings with their Create issue buttons
    Given the app is open
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "health-730"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard's analysis has no refactor ranking row
    When I start the analysis in the wizard
    Then the progress tray shows the project "health-730" as analyzed
    And the wizard's analysis has no refactor ranking row
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review lists the Oracle's findings, each with "Create issue" and "Create issue and prioritize"
    And no finding of the review has an issue yet
    And the review's analysis costs list the project map and no refactor ranking

  # #781: the review's project card shows the languages as the Health tab does, and the Project type opens on
  # the kind the analysis detected (the sample repository has no UI: backend). A local repository has no
  # issues to read, so the Backlog card ends on its empty line; its "Reading issues" state cannot be held here
  # (the backlog is not an onboarding job): the unit tests cover it.
  @issue-781
  Scenario: Step 4 shows the language bar, the detected project type and the Backlog card's last activity line
    Given the app is open
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "review-781"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    Then the progress tray shows the project "review-781" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review's project card shows the language bar led by "JavaScript", its legend ordered by share
    And the review's Project type opens on "backend", marked as detected
    And the review's Backlog card ends with "No open issues."

  # #846: Finish (pt-BR "Concluir") opened the project page with the Start panel open on analyze-project while
  # the onboarding's own analysis was still running in the tray. Another holder of the machine's analysis slot
  # keeps that analysis running (as in "Finish does not wait for an analysis that is still running").
  @issue-846
  Scenario: Finishing the onboarding opens the project page without the Start panel, the analysis still running in the tray
    Given the app is open while another analysis holds the machine's analysis slot
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "finish-846"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    And I go to the next step of the wizard
    Then the wizard is on its "review" step
    When I finish the wizard
    Then the project wizard closes right away
    And the project page of "finish-846" is open
    And the Start panel is not shown
    And the progress tray shows the project "finish-846" as analyzing

  # #846: while the onboarding's analysis runs, starting analyze-project on the same project says an analysis is
  # already running and starts no second one (the Start panel stays open, no Run screen comes up).
  @issue-846
  Scenario: Starting analyze-project while the onboarding's analysis runs says one is already running and starts no second one
    Given the app is open while another analysis holds the machine's analysis slot
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "busy-846"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    And I go to the next step of the wizard
    And I finish the wizard
    Then the progress tray shows the project "busy-846" as analyzing
    When I open "Projects" in the sidebar
    And I choose Start workflow on the project "busy-846" in the Projects screen
    And I choose the workflow "analyze-project" in the Start panel
    And I start the chosen workflow from the Start panel
    Then the app says an analysis of the project is already running
    And no second run of the workflow "analyze-project" has started

  # #845: a GitHub repository whose Issues are turned off is a state of the repository, not a failed read: the
  # review's Backlog card and the Backlog screen say so, with no Retry and a link to the repository's settings, and
  # the onboarding still finishes. A network failure still shows its reason and Retry. gh's answer is simulated (an
  # E2E hook standing for gh issue list, see onboarding.steps.js).
  @issue-845
  Scenario: Importing a GitHub repository whose Issues are turned off says so on the review and in the Backlog, and the project still opens
    Given the app is open where the GitHub repositories I import have their Issues turned off
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "noissues-845"
    And I go to the next step of the wizard
    And I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    And the review's Backlog card says "Issues are turned off in this repository" without a Retry
    And the review's Backlog card links to the repository's settings
    When I type the idea "Turn the issues on later" in the review
    And I finish the wizard
    Then the project wizard closes right away
    And the project page of "noissues-845" is open
    When I open "Backlog" in the sidebar
    And I choose the project "noissues-845" in the header
    Then the Backlog says "Issues are turned off in this repository" and shows no sync error
    When I open "Inbox" in the sidebar
    Then the Inbox lists the idea "Turn the issues on later"

  @issue-845
  Scenario: A network failure while reading a GitHub repository's issues still says why and offers Retry
    Given the app is open where reading GitHub issues fails because the network is down
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "offline-845"
    And I go to the next step of the wizard
    And I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    And the review's Backlog card says why the issues could not be read, mentioning "error connecting to api.github.com", and offers a Retry
    And the review's Backlog card does not say "Issues are turned off in this repository"
