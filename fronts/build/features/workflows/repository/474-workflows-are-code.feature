@screen-workflows-repository
Feature: Workflows, skills and seeds are code
  A workflow, a skill or a seed runs commands and prompts agents with tools: it is code, not data.
  The Workflows screen says so, and the app warns once, the first time a workflow, skill or seed that
  is not bundled with the app is imported or saved (one confirmation per file, by its fingerprint,
  like Run App's local preview confirmation). Bundled ones never warn.

  # journey (#220): the Definitions tab's note (#474), then its groups (#289; they replace the category
  # sections and their one-line explanations of #485): Code & Build first with one card per issue type,
  # its filters and the import card; Ship & Maintain below; Planning & Design beside Monitor & Improve;
  # the AI Arena only in the sidebar. Assumes the issue type "feat" is installed in the demo workspace
  # (feature.yaml), so the "Not installed" filter hides it.
  @issue-474 @issue-485 @issue-289
  Scenario: The Workflows screen says workflows, skills and seeds are code, and groups the workflows by what they are for
    Given the app is open
    When I open "Workflows" in the sidebar
    Then the Workflows screen is on its "Catalog" tab
    And the Workflows screen notes that workflows, skills and seeds are code, to install only ones you trust
    And the Workflows screen shows the groups "Code & Build, Ship & Maintain, Planning & Design, Monitor & Improve" in order, the last two side by side
    And the "Code & Build" group shows a card for each issue type "feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert"
    And the "Code & Build" group offers the filters "All, Adjusted, Not installed" and a card to import a workflow
    And the workflow "release.yaml" is in the "Ship & Maintain" group only
    And the workflow "write-doc.yaml" is in the "Planning & Design" group only
    And the workflow "analyze-project.yaml" is in the "Monitor & Improve" group only
    And the Workflows screen does not show "AI Arena"
    When I filter the issue types by "Not installed"
    Then only the issue types not installed are shown, not "feat"

  # Assumes a workflow file copied into the workspace's workflows folder (not bundled, never confirmed)
  # stands for one imported from someone else; the Builder opens it editable.
  # journey (#220): a workflow that is not bundled warns once that it is code, then saving it again does not warn
  @issue-474
  Scenario: Saving a workflow that is not bundled warns once that it is code, confirming saves it, and saving it again does not warn again
    Given the app is open
    And the workspace's workflows folder has a workflow "shared-retrospective.yaml" that is not bundled
    When I open "Workflows" in the sidebar
    And I open the "Builder" tab of the Workflows screen
    And I open the workflow "shared-retrospective.yaml" in the builder
    And I set the builder's description to "Reviews a finished run, shared by a colleague"
    And I save the workflow in the builder
    Then a warning says workflows, skills and seeds are code, to install only ones you trust
    And the workflow file "shared-retrospective.yaml" does not hold "Reviews a finished run, shared by a colleague"
    When I confirm the code warning
    Then the workflow file "shared-retrospective.yaml" holds "Reviews a finished run, shared by a colleague"
    When I set the builder's description to "Second edit"
    And I save the workflow in the builder
    Then the workflow file "shared-retrospective.yaml" holds "Second edit"
    And no code warning shows
