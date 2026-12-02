@screen-project-wizard-workflows
Feature: A project whose repository has its own workflows uses them, and the wizard does not ask the app's
  A repository with its own workflows (.craftorio/workflows/*.yaml, declared by file in its .craftorio/project.yaml)
  uses them by default (owner's decision): step 3 of the project wizard shows them under "Repository workflows"
  ("Workflows do repositório") as the project's workflows instead of the choice among the app's workflows, which
  stay an option, "Also use the app's workflows" ("Usar também os do app"), off by default. Each repository
  workflow not accepted yet shows "Review and accept" ("Revisar e aceitar") right there; the review step's
  Workflows card says which are accepted and which still need review. A repository without workflows of its
  own: the wizard asks as today (#142). The interface is in English here; Portuguese in brackets.

  # One of the two is accepted the way the owner does it: "Review and accept" on step 3 leads to Workflows ›
  # Definitions, the owner accepts it there, and the onboarding is continued from the Projects screen
  @issue-142
  Scenario: Step 3 shows the repository's workflows as the project's, without asking the app's, and offers to accept the one not accepted yet
    Given the app is open
    And a local git repository whose manifest declares its own workflows "ai-development-local-hero" and "ai-development-remote-hero" is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "repo-flows-142"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard's step 3 shows the repository workflows "ai-development-local-hero" and "ai-development-remote-hero" as the project's workflows
    When I choose "Review and accept" on the repository workflow "ai-development-local-hero" in the wizard
    Then the workflow "ai-development-local-hero" is not accepted
    When I accept the workflow "ai-development-local-hero"
    Then the workflow "ai-development-local-hero" is accepted
    When I open "Projects" in the sidebar
    And I continue the onboarding of the project "repo-flows-142" from the Projects screen
    Then the wizard is on its "analysis" step
    And the wizard's step 3 shows the repository workflows "ai-development-local-hero" and "ai-development-remote-hero" as the project's workflows
    And the wizard's step 3 does not ask which of the app's workflows to use
    And the wizard's "Also use the app's workflows" option is off
    And the wizard shows the repository workflow "ai-development-local-hero" as accepted
    And the wizard shows the repository workflow "ai-development-remote-hero" as not accepted yet, offering "Review and accept"

  @issue-142
  Scenario: The review's Workflows card says which repository workflows are accepted and which still need review
    Given the app is open
    And a local git repository whose manifest declares its own workflows "ai-development-local-hero" and "ai-development-remote-hero" is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "repo-review-142"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    When I choose "Review and accept" on the repository workflow "ai-development-local-hero" in the wizard
    And I accept the workflow "ai-development-local-hero"
    Then the workflow "ai-development-local-hero" is accepted
    When I open "Projects" in the sidebar
    And I continue the onboarding of the project "repo-review-142" from the Projects screen
    Then the wizard is on its "analysis" step
    When I go to the next step of the wizard
    Then the wizard is on its "review" step
    And the review's Workflows card says "ai-development-local-hero" is accepted and "ai-development-remote-hero" still needs review

  @issue-142
  Scenario: A repository without workflows of its own: step 3 asks the app's workflow choice as today
    Given the app is open
    And a local git repository with some code is ready to import
    When I open the project wizard
    And I choose to import a repository in the wizard
    And I enter the local repository and the project name "no-repo-flows-142"
    And I go to the next step of the wizard
    Then the wizard is on its "analysis" step
    And the wizard shows no repository workflows
    And the wizard's suggested workflows offer "Analyze with AI" and "Define manually" and no workflow yet
