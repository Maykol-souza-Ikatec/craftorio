@screen-settings-execution
Feature: Control channel
  An outside session (a terminal, another agent) can drive this app through a local control
  channel, on by default (#32) and turned off from Settings; human gates stay closed to it either way.

  # Settings › Execution has the switch "Allow outside sessions to control this app" (checkbox,
  # data-testid="setting-control-channel", data-setting="controlChannel"), its one-line description, and
  # data-testid="control-channel-status" (address and endpoint file) (#336). While the channel is on, the
  # row shows the path of the craftorio-ctl binary (data-testid="control-ctl-path": resources/bin in the
  # packaged app, native/target/... in a dev checkout) and a "Copy" button (data-testid="control-ctl-copy")
  # that puts that path on the clipboard; both are gone while the channel is off (#342)
  @issue-336 @issue-32 @issue-342
  Scenario: The control channel is on by default, says human gates stay closed and shows the craftorio-ctl path to copy; unticking it removes the endpoint file and the path
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the "Allow outside sessions to control this app" switch is turned on
    And the "Allow outside sessions to control this app" switch's description mentions "human gates"
    And the workspace's control endpoint file gives a 127.0.0.1 address and a token
    And the control channel status shows the endpoint file's port and path
    And the control channel shows the path of "craftorio-ctl"
    When I copy the control channel's "craftorio-ctl" path
    Then the clipboard holds the "craftorio-ctl" path shown
    When I turn off the "Allow outside sessions to control this app" switch
    Then the "Allow outside sessions to control this app" switch is turned off
    And the workspace has no control endpoint file
    And the control channel status shows no port
    And the control channel offers no "craftorio-ctl" path to copy

  @issue-336
  Scenario: Turning the control channel on shows its port and writes the endpoint file, turning it off again removes it
    Given the app is open
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I turn on the "Allow outside sessions to control this app" switch
    Then the workspace's control endpoint file gives a 127.0.0.1 address and a token
    And the control channel status shows the endpoint file's port and path
    When I turn off the "Allow outside sessions to control this app" switch
    Then the "Allow outside sessions to control this app" switch is turned off
    And the workspace has no control endpoint file
    And the control channel status shows no port

  # #32: a workspace whose saved settings say the owner turned the channel off keeps it off
  @issue-32
  Scenario: A control channel the owner turned off stays off
    Given the app is open on a workspace where the control channel was turned off
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the "Allow outside sessions to control this app" switch is turned off
    And the workspace has no control endpoint file
    And the control channel status shows no port
