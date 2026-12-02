@screen-project-wizard-next-steps
Feature: Project wizard › After the wizard: the progress tray and the project page's Next steps card
  A new-project wizard (Start, Repository, Analysis & workflows, Review) imports a GitHub or GitLab
  repository: it checks the access before it clones, says what went wrong and what to do next when
  something fails, shows what the analysis costs before anything is spent, and lets the owner skip
  it. While the wizard is open the import's progress shows inside it and the progress tray is hidden
  (#724); once the wizard closes the tray follows the imports still running or failed.

  @issue-641
  Scenario: The progress tray keeps following the import after the wizard is closed
    Given the app is open
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "tray-641"
    And I go to the next step of the wizard
    And I close the project wizard
    Then the project wizard is not shown
    # #724: once the wizard closes the tray keeps only the imports running or failed; this one is cloned
    And the progress tray does not list the project "tray-641"

  # #724: the progress tray never covers the wizard. The simulated clone is held (an E2E hook, see
  # onboarding.steps.js) so the import is still running while it is checked.
  @issue-724
  Scenario: While an import runs the wizard shows its progress and the tray stays hidden, never covering the wizard's action
    Given the app is open while the clone of an import keeps running
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "running-724"
    And I go to the next step of the wizard
    Then the wizard shows the import of "running-724" running with a spinner
    And the progress tray is not shown
    And the wizard's action button is visible and nothing covers it

  @issue-724
  Scenario: Closing the wizard while an import runs shows the import in the progress tray
    Given the app is open while the clone of an import keeps running
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "closed-724"
    And I go to the next step of the wizard
    And I close the project wizard
    Then the project wizard is not shown
    And the progress tray shows the project "closed-724" as cloning with a spinner

  # The simulated clone is slowed (an E2E hook, see onboarding.steps.js) so it ends after the wizard closed.
  @issue-724
  Scenario: An import that ends after the wizard closed leaves the tray and says so with a way to open the project
    Given the app is open where the clone of an import takes 8 seconds
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "toast-724"
    And I go to the next step of the wizard
    And I close the project wizard
    Then the progress tray shows the project "toast-724" as cloning with a spinner
    And the app says "toast-724 imported" and offers to open the project
    And the progress tray does not list the project "toast-724"
    When I open the project from the "toast-724 imported" notice
    Then the project page of "toast-724" is open

  @issue-642
  Scenario: The Next steps card leads to its screens and stays gone once dismissed
    Given the app is open
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "dismiss-642"
    And I go to the next step of the wizard
    And I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    When I finish the wizard
    Then the project page shows the Next steps card
    When I open the "Keep refactoring" entry of the Next steps card
    Then the project tab "Health" is selected
    When I open "Projects" in the sidebar
    And I open the project "dismiss-642" from the Projects screen
    Then the project page shows the Next steps card
    When I dismiss the Next steps card
    Then the project page does not show the Next steps card
    When I reload the app
    And I open "Projects" in the sidebar
    And I open the project "dismiss-642" from the Projects screen
    Then the project page of "dismiss-642" is open
    And the project page does not show the Next steps card

  # #744: the Next steps card starts with "Create an issue with the PO"; its "Open the PO" opens the Product
  # Owner's chat on Register an issue, for the project, its message box focused. A project whose analysis was
  # skipped has no refactor proposals, so the card shows no refactors step (never "File and add 0"). A step
  # that cannot be used yet (release CI, screenshots) says why, in its button's tooltip and in a visible line.
  @issue-744
  Scenario: The Next steps card starts with "Create an issue with the PO", whose "Open the PO" opens the Product Owner on an issue for the project
    Given the app is open
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "po-744"
    And I go to the next step of the wizard
    And I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    When I finish the wizard
    Then the project page shows the Next steps card
    And the first step of the Next steps card is "Create an issue with the PO" with the button "Open the PO"
    When I click "Open the PO" in the Next steps card
    Then the Product Owner's chat is open on "Register an issue" for the project "po-744"
    And the Product Owner's message box is focused

  @issue-744
  Scenario: With no refactor proposals the Next steps card has no refactors step
    Given the app is open
    And a local git repository is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "norefactor-744"
    And I go to the next step of the wizard
    And I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    When I finish the wizard
    Then the project page shows the Next steps card
    And the Next steps card has no refactors step and no button that adds 0

  # #75: the screenshots step is only kept for a project with a user interface, so the repository is a web front end
  @issue-744
  Scenario: A step of the Next steps card that cannot be used yet says why, in its tooltip and in a visible line
    Given the app is open
    And a local git repository of a web front end is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "later-744"
    And I go to the next step of the wizard
    And I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    When I finish the wizard
    Then the project page shows the Next steps card
    And the Next steps card shows "release CI" and "screenshots" as coming later
    And every disabled step of the Next steps card says why, in its tooltip and in a visible line

  # #22: the project page opened after the onboarding reads what it recorded. An idea already in the project's
  # Inbox marks "Capture the first idea" done (or leaves it out); a backend project is not offered the screenshots
  # investigation (or it is disabled, saying the project has no interface); the Feature workflow's card describes
  # the variant picked in step 3, not the generic "Tests first" of the workflow file. The project is written as the
  # wizard's Finish leaves it (its kind, its Feature variant, the Next steps card open, the review's idea).
  @issue-22
  Scenario: A backend project with an idea in its Inbox sees the idea step done and no screenshots step
    Given the app is open
    And the workspace has a just-onboarded "backend" project "api-22" with the idea "Export orders as CSV" in its Inbox
    When I open "Projects" in the sidebar
    And I open the project "api-22" from the Projects screen
    Then the project page shows the Next steps card
    And the Next steps card shows the first idea as captured
    And the Next steps card does not propose investigating screenshots

  @issue-22
  Scenario: A frontend project with no idea yet is still offered the Inbox and the screenshots step
    Given the app is open
    And the workspace has a just-onboarded "frontend" project "web-22" with no idea in its Inbox
    When I open "Projects" in the sidebar
    And I open the project "web-22" from the Projects screen
    Then the project page shows the Next steps card
    And the Next steps card still offers "Open Inbox" for the first idea
    And the Next steps card still lists the screenshots step

  @issue-22
  Scenario: The Feature workflow card of a project working "Local merge · code first" does not describe tests first
    Given the app is open
    And the workspace has a just-onboarded "backend" project "code-22" whose Feature workflow is "Local merge · code first"
    When I open "Projects" in the sidebar
    And I open the project "code-22" from the Projects screen
    And I open the "Settings" project tab
    Then the project's Workflows block shows exactly the card "feature"
    And the workflow card "feature" does not say "Tests first"

  # #75: the screenshots step is not offered to a project with no interface: one the analysis detected as backend
  # (the sample repository has no UI), or one kept as backend. Left out, not shown disabled (#22 accepted both).
  # #57: a new project is asked its kind (Frontend by default, which lists the step); one created as backend does not.
  @issue-75
  Scenario: An imported repository detected as backend sees no screenshots step
    Given the app is open
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "detected-75"
    And I go to the next step of the wizard
    And I start the analysis in the wizard
    Then the progress tray shows the project "detected-75" as analyzed
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review's Project type opens on "backend", marked as detected
    When I finish the wizard
    Then the project page of "detected-75" is open
    And the project page shows the Next steps card
    And the Next steps card has no screenshots step

  # the type picked later wins, and the card follows it with no reload of the app. Edit profile shows once the
  # interview's analysis ran (simulated: no model call).
  @issue-75
  Scenario: A backend project changed to frontend in Ways of working is offered the screenshots step again
    Given the app is open
    And the workspace has a just-onboarded "backend" project "kind-75" with no idea in its Inbox
    When I open "Projects" in the sidebar
    And I open the project "kind-75" from the Projects screen
    Then the project page shows the Next steps card
    And the Next steps card has no screenshots step
    When I open the Ways of working interview
    And I start the interview's analysis
    And I change the project's kind to "Frontend" in the interview's profile
    Then the toast says "Saved the project's run defaults"
    When I close the interview
    And I open the "Summary" project tab
    Then the Next steps card still lists the screenshots step
