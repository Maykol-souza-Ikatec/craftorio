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
  # #408: Save is the Builder's primary button, Run a secondary one
  @issue-474 @issue-408
  Scenario: Saving a workflow that is not bundled warns once that it is code, confirming saves it, and saving it again does not warn again
    Given the app is open
    And the workspace's workflows folder has a workflow "shared-retrospective.yaml" that is not bundled
    When I open "Workflows" in the sidebar, then its "Builder" tab
    And I open the workflow "shared-retrospective.yaml" in the builder
    Then "Save" is the builder's primary button and "Run" a secondary one
    When I set the builder's description to "Reviews a finished run, shared by a colleague"
    And I save the workflow in the builder
    Then a warning says workflows, skills and seeds are code, to install only ones you trust
    And the workflow file "shared-retrospective.yaml" does not hold "Reviews a finished run, shared by a colleague"
    When I confirm the code warning
    Then the workflow file "shared-retrospective.yaml" holds "Reviews a finished run, shared by a colleague"
    When I set the builder's description to "Second edit"
    And I save the workflow in the builder
    Then the workflow file "shared-retrospective.yaml" holds "Second edit"
    And no code warning shows

  # #408: the Builder opens on a new workflow (no name, one desk "step_1" with no task). Run stays disabled
  # until the workflow has a name and every step a task, the reason written next to it
  # (data-testid="wb-run-reason"); a desk added with "+ Desk" is step 2 and has no task yet.
  # #386: the Builder left the menu; the Catalog's "New workflow" opens it on a new workflow
  @issue-408 @issue-386
  Scenario: A new workflow's Run waits for its name and every step's task, saying what is missing
    Given the app is open
    When I open "Workflows" in the sidebar, then its "New workflow" button
    Then the Workflows screen is on its "Builder" tab
    And "Save" is the builder's primary button and "Run" a secondary one
    And the builder's "Run" button is disabled, saying "Missing: name and step 1 task"
    When I fill the builder's "Workflow name" with "triage-notes"
    Then the builder's "Run" button is disabled, saying "Missing: step 1 task"
    When I fill the builder's "What the agent does in this step" with "Summarise the issue in three lines"
    Then the builder's "Run" button is enabled, with no missing reason
    When I click "+ Desk" in the builder
    Then the builder's "Run" button is disabled, saying "Missing: step 2 task"
    When I fill the builder's "What the agent does in this step" with "Suggest a label for the issue"
    Then the builder's "Run" button is enabled, with no missing reason

  # #408: the Builder's labels go through the catalogs. With the interface in Português (Brasil), the new
  # workflow's desk (selected) and then an approval gate (selected once added, reviewer "A person") show
  # no English label; the category options are read from the Builder's text too
  # (data-testid="workflow-builder" on the Builder's area).
  @issue-408
  Scenario: With the interface in Portuguese the Builder shows no English labels
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And I open "Workflows" in the sidebar, then its "Construtor" tab
    Then the builder shows "Importar agente, Somente leitura, Pode editar arquivos e rodar comandos, Padrão, Baixo, Médio, Alto, Muito alto"
    And the builder does not show "Plan & Design, Code & Build, Monitor & Improve, Custom, Import an agent, Random agent, Read-only, Can edit files and run commands"
    And "Salvar" is the builder's primary button and "Executar" a secondary one
    When I click "+ Gate de aprovação" in the builder
    Then the builder does not show "A person, An AI agent, Plan & Design, Code & Build, Monitor & Improve"
