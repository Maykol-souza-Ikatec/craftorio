@exploratory @issue-222 @screen-exploratory
Feature: Exploratory battery: the eight whole paths, from the Setup to the city and a first simulated run
  The battery's paths P1 to P8 (docs/agents/testing/exploratory.md, part 2): each starts on a real first start
  (an empty workspace and data folder), skips the Setup, creates the project from Home through the wizard
  (Start, source, analysis, review), finishes it with "Finish and open the city", then starts a first simulated
  run where the path has one. Every import is a local repository built by the scenario: nothing leaves the
  machine. Simulation only.

  # P3 and P4 import a local repository in place of GitHub's list (G1) and a GitHub URL (G2): no account answers
  # offline. Runs stay in Local mode: the PR-mode run of P4 is after-onboarding.feature's F2 (a fake platform).
  # The real analysis of P3 stays manual.
  # The feature runs that wait at a gate pick Validation "Validated" (#777): with the default "Automatic" a
  # simulated run ends without one (#220). The fix workflow has no Validation and no gate by default (only
  # "Approve before merge", #634), so P3 and P6 follow their fix run to its end.
  @P1 @O1 @N1 @A7 @R3 @R5
  Scenario: P1, a new full-stack project, the idea typed in the review, the city, then a feature run
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    Then Home says there is no project yet and offers to create one
    When I choose to create a project from Home
    And I choose to create a new project in the wizard
    Then the new project starts with "README and .gitignore"
    And the wizard asks "What you are building" with "Full-stack" chosen
    When I name the new project "Garden Log"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard's step 3 lists the workflows and no analysis
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    When I type the idea "Export the city as an image" in the review
    Then the review's City card still offers "Finish and open the city"
    When I open the city from the review
    Then the project page of "Garden Log" is open
    When I choose Start workflow on the project page
    Then the Start panel opens on the workflow "feature"
    When I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    Then a gate card waits for my approval

  @P2 @N3 @N4 @A7 @R1
  Scenario: P2, an empty new project, its answers and a required name, then the city, no run
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I choose to create a new project in the wizard
    Then the next step of the wizard is unavailable
    When I start the new project with "Empty"
    And I answer "Pull requests on the remote repository" to "How changes reach main" in the wizard
    And I answer "On pull requests and releases" to "CI (automatic builds and tests)" in the wizard
    And I answer "Every merge" to "How you release" in the wizard
    Then the wizard asks "How changes reach main" with "Pull requests on the remote repository" chosen
    And the wizard asks "CI (automatic builds and tests)" with "On pull requests and releases" chosen
    And the wizard asks "How you release" with "Every merge" chosen
    When I name the new project "rascunho"
    And I clear the new project's name
    Then the wizard says under the project name that a name is required
    When I name the new project "Blank Slate"
    Then the wizard no longer says that a project name is required
    When I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the workspace's "repos/blank-slate" is a git repository with no commit
    And the wizard's step 3 lists the workflows and no analysis
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    When I pick "Frontend" as the review's Project type
    And I open the city from the review
    Then the project page of "Blank Slate" is open

  @P3 @A1 @R4
  Scenario: P3, an imported repository analysed in simulation, its review, the city, then a fix run
    Given the app is open on a new workspace
    And a local git repository with some code is ready to import
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "shop-222"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard says what the analysis may cost before anything starts
    When I start the analysis in the wizard
    Then the progress tray shows the project "shop-222" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review shows the project's city and its backlog
    And the review's Backlog card ends with "No open issues."
    When I open the city from the review
    Then the project page of "shop-222" is open
    When I choose Start workflow on the project page
    And I choose the workflow "Fix" in the Start panel
    And I start a simulated run with the task "Fix the /health endpoint returning 500"
    Then the run ends successfully

  @P4 @G3 @A2 @A3 @A9 @R2
  Scenario: P4, a repository that does not exist, edited to a local one, workflows defined by hand, the city
    Given the app is open on a new workspace where GitHub says the repository I import does not exist
    And a local git repository with some code is ready to import
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I choose to import a repository in the wizard
    And I enter the repository "https://github.com/craftorio-e2e/does-not-exist-222" and the project name "missing-222"
    And I go to the next step of the wizard
    Then the wizard offers to edit the repository
    When I edit the repository in the wizard
    And I enter the local repository and the project name "manual-222"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard does not let me continue before the workflows are defined
    When I choose "Define manually" in the wizard's suggested workflows
    Then the wizard lets me continue to the review
    When I pick "Local merge · tests first" for the suggested "feature" workflow
    Then the suggested "feature" workflow has "Local merge · tests first" picked
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review says "The analyses were skipped: you can start them later."
    When I ask the review to detect the Project type from the files
    Then the review says which Project type it found in the files, or that it found none
    When I open the city from the review
    Then the project page of "manual-222" is open

  @P5 @L1 @A2 @A8 @R1
  Scenario: P5, a local folder with a remote, the Remote way of working, the city, then a feature run
    Given the app is open on a new workspace
    And a local git repository whose remote is "https://github.com/acme/widget.git" is ready to import
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "widget-222"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    When I choose "Define manually" in the wizard's suggested workflows
    Then the wizard's suggested workflows use the "Remote" way of working
    And the suggested "feature" workflow has "Remote PR · code first" picked
    And the wizard has the "Light" work model picked
    And the "Standard" work model cannot be picked yet, marked "Coming soon"
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    When I open the city from the review
    Then the project page of "widget-222" is open
    When I choose Start workflow on the project page
    And I choose the workflow "Feature" in the Start panel
    And I pick "Local" for "Mode"
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    Then a gate card waits for my approval

  @P6 @L2 @A1 @R4
  Scenario: P6, a local folder without a remote, analysed in simulation, the city, then a fix run
    Given the app is open on a new workspace
    And a local git repository with some code is ready to import
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "plain-222"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    When I start the analysis in the wizard
    Then the progress tray shows the project "plain-222" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review's Backlog card ends with "No open issues."
    When I open the city from the review
    Then the project page of "plain-222" is open
    When I choose Start workflow on the project page
    And I choose the workflow "Fix" in the Start panel
    And I start a simulated run with the task "Fix the /health endpoint returning 500"
    Then the run ends successfully

  @P7 @O3 @L3 @A2 @R2
  Scenario: P7, a folder that is not a git repository, left unchanged, the type detected, the city, no run
    Given the app is open on a new workspace
    And a local folder that is not a git repository is ready to import
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I pick the local repository with the wizard's local repository card
    And I name the project "pasta-222" on the wizard's folder step
    Then the wizard's folder state is "plain"
    And the wizard's folder state says a new git repository will be created and the original folder is not changed
    When I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the picked folder is unchanged and still has no git repository
    When I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    And the review's Project type has "Detect from the files" picked
    When I ask the review to detect the Project type from the files
    Then the review says which Project type it found in the files, or that it found none
    When I open the city from the review
    Then the project page of "pasta-222" is open

  @P8 @O4 @U2 @A2
  Scenario: P8, any git URL given as a local path, cloned into the workspace, the city, then a refactor run
    Given the app is open on a new workspace
    And a local git repository in the folder "repos/notes-222" is ready to import
    When I skip the Setup and confirm
    And I choose to create a project from Home
    And I choose the other source "Import from any git URL" in the wizard
    Then the wizard is on its "repository" step
    And the wizard's git URL field is ready to type in
    When I type the local repository's folder path in the wizard
    Then the wizard does not show "GitHub" as the repository's provider
    And the wizard says the repository will be cloned into the folder "notes-222"
    When I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the workspace has the repository cloned into the folder "notes-222"
    When I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    When I open the city from the review
    And I choose Start workflow on the project page
    And I choose the workflow "refactor" in the Start panel
    And I start a simulated run with the task "Extract the date helpers into their own module"
    Then the run is running
