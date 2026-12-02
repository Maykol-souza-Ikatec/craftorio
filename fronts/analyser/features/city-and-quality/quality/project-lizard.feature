@screen-city-and-quality-quality
Feature: When code files would stay unmeasured for complexity, the project's facts offer to install lizard
  JavaScript and TypeScript are measured inside the app; the other languages need lizard (#385). When a
  project's quality facts are generated (onboarding analysis, Refresh, the Quality tab) and code files would
  stay without a complexity measurement on a machine without lizard, the screen asks (#202): "1 code file
  stays without complexity measurement (Python). Install lizard now?" with Install, Not now and Don't ask
  again (per machine; a setting undoes it). Install runs the command in the command terminal of the dock,
  where its command and output show, then the facts are measured again. The "not measured" sentence with
  its install line ("pip install lizard") stays on the tab whatever the answer.
  The machine without lizard is simulated (CRAFTORIO_E2E_CLI_MISSING=lizard, simulation only), so these
  scenarios do not depend on whether lizard is on the machine running the suite; the install is simulated
  too (the command terminal shows the command, nothing runs).

  @issue-202
  Scenario: A project with code files lizard would measure asks to install it, naming how many and their languages
    Given the app is open on a machine without lizard
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Quality" project tab
    Then the Quality tab asks to install lizard for 1 code file in "Python"
    And the lizard prompt offers "Install", "Not now" and "Don't ask again"
    When I answer "Not now" to the lizard prompt
    Then the Quality tab does not ask to install lizard
    And the Health tab says how to measure it with "pip install lizard", which needs Python

  @issue-202
  Scenario: "Don't ask again" hides the lizard prompt, and it is not asked again when the facts are generated again
    Given the app is open on a machine without lizard
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Quality" project tab
    Then the Quality tab asks to install lizard for 1 code file in "Python"
    When I answer "Don't ask again" to the lizard prompt
    Then the Quality tab does not ask to install lizard
    When I reload the app
    And I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Quality" project tab
    Then the Health tab lists "Python" as the only language whose complexity is not measured
    And the Quality tab does not ask to install lizard

  @issue-202
  Scenario: Install runs the lizard install in the command terminal, showing its command
    Given the app is open on a machine without lizard
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Quality" project tab
    Then the Quality tab asks to install lizard for 1 code file in "Python"
    When I answer "Install" to the lizard prompt
    Then the terminal shows "lizard"
