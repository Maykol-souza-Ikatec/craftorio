@screen-settings-execution
Feature: Settings › Execution: memory guard, concurrent runs and the base check
  Settings save as soon as a choice is made, and the choice survives a reload.

  # Assumes Settings › Execution gets a "Memory guard" group under "Concurrent runs" (#276). Since #129 the
  # guard is off by default and its limit and floor show only while it is on: the scenarios turn it on first.
  @issue-276
  Scenario: A new memory guard limit is kept after the app reloads
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I turn the memory guard on
    And I set the memory guard's limit to 30
    And I reload the app
    And I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the memory guard's limit is 30

  @issue-276
  Scenario: A memory guard limit out of range shows an error and is not saved
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I turn the memory guard on
    And I set the memory guard's limit to 95
    Then the memory guard's limit field shows an error
    When I reload the app
    And I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the memory guard's limit is 25

  # #129: the memory guard is off by default (DEFAULT_SETTINGS.memoryGuard.enabled false), in the demo
  # seed's settings.json and in a workspace that never saved it; its limit and floor stay 25% and 10%.
  # #221: one journey for #129's fresh workspace and #276's limit in GB once turned on.
  @issue-129 @issue-276
  Scenario: In a fresh workspace the memory guard is off, its limit and floor hidden, and turned on it gives its limit in GB for this machine
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the memory guard is off
    And the memory guard's limit and floor are hidden
    When I turn the memory guard on
    Then the memory guard is on
    And the memory guard's limit is 25
    And the memory guard's floor is 10
    And the memory guard's hint gives its limit in GB for this machine

  @issue-129
  Scenario: In a workspace that never saved the memory guard, turning it on shows a 25% limit and a 10% floor, and it stays on
    Given the app is open
    And the workspace never saved its "memory guard setting"
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the memory guard is off
    When I turn the memory guard on
    Then the memory guard's limit is 25
    And the memory guard's floor is 10
    When I reload the app
    And I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the memory guard is on

  # Settings › Execution › Concurrent runs shows this machine's profile (#367); the CI machine varies,
  # so the scenarios check the line's shape, never its numbers
  @issue-367
  Scenario: Concurrent runs sizes the runs and test workers from this machine, in auto state, and "Use these values" fills the maximum from it
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then Concurrent runs shows this machine's threads and memory, with the runs and test workers it allows
    And the machine profile is in auto state
    And the machine profile offers "Use these values"
    And the machine profile does not offer "back to auto"
    When I use the machine profile's values
    Then the maximum concurrent runs is the machine profile's runs at once

  @issue-367
  Scenario: A manual maximum wins over the machine profile until I go back to auto
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I set the maximum concurrent runs to 3
    Then the machine profile is in manual state
    And the machine profile offers "back to auto"
    When I reload the app
    And I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the maximum concurrent runs is 3
    And the machine profile is in manual state
    When I go back to auto in the machine profile
    Then the machine profile is in auto state
    And the machine profile does not offer "back to auto"

  # #405: Settings › Execution's red-base choice (data-testid="base-check-on-red"), setting baseCheck.onRed
  # #85 changed the default from "Issue + fix item" to "Off"
  @issue-405
  Scenario: Settings › Execution offers what happens when the base goes red, off by default
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the red-base choice offers "Off", "Issue only" and "Issue + fix item", with "Off" selected

  # #85: the base check is off until the owner turns it on. The demo seed writes every default into
  # settings.json, so the scenario takes baseCheck out first. The help (data-testid="base-check-help")
  # says it is off by default and what turning it on does.
  @issue-85
  Scenario: A workspace that never saved the base check shows it Off, and the help says what turning it on does
    Given the app is open
    And the workspace never saved its "base check setting"
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the red-base choice offers "Off", "Issue only" and "Issue + fix item", with "Off" selected
    And the base check help mentions "off by default"
    And the base check help mentions "issue"
    And the base check help mentions "Fix the base"
