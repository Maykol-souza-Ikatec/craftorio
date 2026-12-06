@screen-settings-general
Feature: Developer mode shows the lab screens
  Settings › Execution's old "Developer mode" switch, which made the runs simulated, is now called
  "Simulation mode" and works as before. A new "Developer mode" switch, off by default, shows the screens
  that are not fully ready yet: Inbox, Discovery, Findings and Errors. With it on they appear in
  their usual place in the sidebar, each with a blue LAB flag; with it off they are not in the sidebar, and
  a lab screen that is open goes back to Home. Documents is a regular screen (#351): always in the sidebar,
  never with a LAB flag.

  # The demo workspace has both switches on (the rest of the suite opens lab screens), so these scenarios
  # start from a workspace that never saved either switch: the defaults, both off.
  @issue-215
  Scenario: By default the sidebar does not show the lab screens
    Given the app is open on a workspace that never turned on Simulation mode nor Developer mode
    Then the sidebar offers "Backlog"
    And the sidebar does not offer "Inbox"
    And the sidebar does not offer "Discovery"
    And the sidebar does not offer "Findings"
    And the sidebar does not offer "Errors"

  # #351: Documents is where the SDLC flow starts, so a fresh install shows it under Plan & Design
  @issue-351
  Scenario: A fresh workspace shows Documents in the sidebar, without a LAB flag
    Given the app is open on a workspace that never turned on Simulation mode nor Developer mode
    Then the sidebar offers "Documents" without a LAB flag
    And the sidebar offers "Mockups"
    And the sidebar does not offer "Inbox"

  # Developer mode and Simulation mode are independent: turning one on leaves the other as it is
  @issue-215
  Scenario: Turning Developer mode on shows the lab screens with a LAB flag, and turning it off hides them at once
    Given the app is open on a workspace that never turned on Simulation mode nor Developer mode
    When I open "Settings" in the sidebar
    And I open the "Advanced" settings tab
    Then the "Simulation mode" switch is turned off
    And the "Developer mode" switch is turned off
    When I turn on the "Developer mode" switch
    Then the sidebar offers "Inbox" with a LAB flag
    And the sidebar offers "Discovery" with a LAB flag
    And the sidebar offers "Findings" with a LAB flag
    And the sidebar offers "Errors" with a LAB flag
    And the sidebar offers "Documents" without a LAB flag
    And the "Simulation mode" switch is turned off
    When I turn off the "Developer mode" switch
    Then the sidebar does not offer "Inbox"
    And the sidebar does not offer "Errors"
    And the sidebar offers "Documents" without a LAB flag

  # Settings is a screen of its own, so the lab screen is still open only when Developer mode is turned off
  # elsewhere: a saved settings change pushed to the open window (what another window of the app sends; every
  # window follows a settings change at once)
  @issue-215
  Scenario: Turning Developer mode off while a lab screen is open goes back to Home
    Given the app is open on a workspace that never turned on Simulation mode nor Developer mode
    When I open "Settings" in the sidebar
    And I open the "Advanced" settings tab
    And I turn on the "Developer mode" switch
    And I open "Errors" in the sidebar
    Then the Errors screen describes the production errors of "demo-app"
    When Developer mode is turned off by a saved settings change
    Then the sidebar does not offer "Errors"
    And the app is back on Home
