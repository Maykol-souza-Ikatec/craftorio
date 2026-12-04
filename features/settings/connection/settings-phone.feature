@screen-settings-connection
Feature: Settings › Phone gates: pairing a phone
  Settings save as soon as a choice is made, and the choice survives a reload.

  # Assumes Settings gets a "Phone gates" tab holding the phone gates section (#226)
  # The desktop app shows no engine version banner (#339: features/settings/connection/engine-version.feature).
  @issue-226 @issue-339
  Scenario: Settings lists no paired phone yet, then shows a pairing code and a QR code with the setup steps
    Given the app is open
    Then no engine version banner shows
    When I open "Settings" in the sidebar
    And I open the "Notifications" settings tab
    Then the phone gates section lists the paired devices
    And the paired devices list says no phone is paired yet
    When I ask for a code to pair a phone
    Then the phone gates section shows a pairing code
    And the phone gates section shows a QR code to pair a phone
    And the phone gates section lists the steps to reach the gates page from the phone
    And the steps give the gates page's address
