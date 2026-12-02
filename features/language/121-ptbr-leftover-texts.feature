@screen-language
Feature: The last English texts read in Portuguese when the interface is in Português (Brasil)
  With the interface in Português (Brasil), the owner no longer meets English in Settings › General's refusal
  to change the workspace while a run is in progress ("Cannot change the workspace while workflows are
  running."), in the project City's warning when the window cannot draw it ("WebGL is not available in this
  window, so the city cannot be drawn."), nor in the Product Owner's plan (its calibration "Speed-leaning")
  (#121). Steps: features/steps/i18n-121.steps.js and the steps it names.

  # The run is simulated and started in English (the Start panel's steps read English labels); "Validated"
  # stops it at a gate, so it is still in progress when the language is switched and Change… is clicked.
  # The engine refuses before the folder picker opens; the message is Settings › General's
  # data-testid="workspace-folder-error" (role="alert").
  @issue-121
  Scenario: In Português (Brasil), changing the workspace while a run is in progress is refused in Portuguese
    Given the app is open
    And an empty folder
    When I open the Start panel
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    Then a gate card waits for my approval
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And I change the workspace folder to the empty folder
    Then Settings shows a workspace folder message with none of these English texts:
      | Cannot change the workspace |
      | workflows are running       |
    And the workspace folder shown is still the demo workspace

  # No @webgl: the window is made to have no WebGL whatever the machine, so the City shows its warning
  # (data-testid="project-city-message") instead of the drawn city. The language is chosen before the
  # project is opened, so the sidebar entry and the tab read "Projetos" and "Cidade".
  @issue-121
  Scenario: In Português (Brasil), the project City says in Portuguese that it cannot be drawn without WebGL
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and a city plan
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And this window cannot use WebGL
    And I open "Projetos" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Cidade" project tab
    Then the City tab says the city cannot be drawn in this window
    And the open screen shows none of these English texts:
      | is not available in this window |
      | the city cannot be drawn        |

  # The simulated Product Owner plans the demo backlog at its default calibration, 2 (pt-BR "Mais para
  # Velocidade"); its plan and the drawer's calibration choice named it "Speed-leaning".
  @issue-121
  Scenario: In Português (Brasil), the Product Owner's plan names its calibration in Portuguese
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    And I open "Backlog" in the sidebar
    And I open the Product Owner
    And I click the suggested question "Analisar o backlog e propor runs"
    Then the Product Owner answers
    And the Product Owner's drawer shows none of these English texts:
      | Speed-leaning |
      | Planned for   |
