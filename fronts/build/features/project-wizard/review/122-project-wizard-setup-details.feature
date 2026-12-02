@screen-project-wizard-review
Feature: The project wizard takes a repository at the first click, does not call a local folder GitHub, and says what it detected
  On step 2 of an import, a click on a repository right after filtering the list picks it: the first click is
  not lost (#122, G1). Importing from any git URL a folder on this computer does not light the GitHub tab: a
  local repository has no GitHub provider (#122, U2). On the review, asking to detect the project's kind from
  the files shows what was found, or says nothing was found, instead of showing nothing (#122, R2).
  The app's interface is in English in these scenarios.

  # The account's repositories are simulated (CRAFTORIO_E2E_GITHUB_REPOS, see onboarding.steps.js). The click
  # comes right after the filter is typed, the caret still in the filter box, as the owner does.
  @issue-122
  Scenario: Right after filtering the repositories, one click on a repository picks it
    Given the app is open where my GitHub account has the repositories:
      | repository             | updated    |
      | e2e-owner/shop-api     | 2026-11-19 |
      | e2e-owner/field-notes  | 2026-11-18 |
      | acme-labs/billing      | 2026-11-16 |
      | e2e-owner/legacy-shop  | 2026-11-13 |
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I filter my repositories by "legacy" in the wizard
    Then the wizard's repository list shows, in order:
      | e2e-owner/legacy-shop |
    When I click the repository "e2e-owner/legacy-shop" once in the wizard's list
    Then the wizard's repository field holds the repository "e2e-owner/legacy-shop"

  # The folder's plain path is typed key by key in the git URL field (no file:// URL)
  @issue-122
  Scenario: Importing a folder on this computer by its path does not light the GitHub tab
    Given the app is open
    And a local git repository in the folder "repos/notes-122" is ready to import
    When I open the project wizard
    And I choose the other source "Import from any git URL" in the wizard
    And I type the local repository's folder path in the wizard
    Then the wizard does not show "GitHub" as the repository's provider

  # The analysis is left for later, so no kind is known and the review offers "Detect from the files"
  @issue-122
  Scenario: Asking the review to detect the project's kind from the files shows what it found
    Given the app is open
    And a local git repository of a web front end is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "detect-122"
    And I go to the next step of the wizard
    And I define the workflows manually and continue, leaving the analysis for later
    Then the wizard is on its "review" step
    When I ask the review to detect the Project type from the files
    Then the review says which Project type it found in the files, or that it found none
