@exploratory @issue-222 @screen-exploratory
Feature: Exploratory battery: each Settings option changed, the app restarted, the value still there
  The battery's Settings variants (docs/agents/testing/exploratory.md, C11 to C20 and C22), each from a real
  first start (an empty workspace and data folder, the Setup skipped): an option is changed, its effect checked,
  then the app is quit and started again on the same folders ("I restart the app", not a window reload) and the
  value is checked again. Simulation only.

  # C12: the E2E app's workspace is fixed by its environment, so the change is checked on the screen, not across
  # a restart. C14: no remote engine answers offline, so the insecure address is refused and this computer keeps
  # the engine. C21 (phone gates) stays manual.
  @C11
  Scenario: The interface in Portuguese survives a restart
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    And I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "Interface" language
    Then the sidebar offers "Configurações"
    And the sidebar no longer offers "Settings"
    When I restart the app
    And I open "Configurações" in the sidebar
    Then Settings offers the "Geral" tab
    And the "Interface" language is "Português (Brasil)"

  @C11 @C22
  Scenario: The agents' and the issues' languages survive a restart; About shows the version under test
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    And I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I choose "Português (Brasil)" as the "AI agents" language
    And I choose "Español" as the "Issues" language
    And I restart the app
    And I open "Settings" in the sidebar
    And I open the "General" settings tab
    Then the "AI agents" language is "Português (Brasil)"
    And the "Issues" language is "Español"
    When I open the "About" settings tab
    Then Settings shows no sandbox warning

  @C12
  Scenario: The workspace folder changes to an empty folder
    Given the app is open on a new workspace
    And an empty folder
    When I skip the Setup and confirm
    And I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I change the workspace folder to the empty folder
    Then the workspace folder shown is the empty folder
    And Settings shows no workspace folder error

  @C13
  Scenario: Agents & CLIs checks the CLIs and the orchestrator chosen there survives a restart
    Given the app is open on a new workspace of a machine where "Claude Code" and "Codex CLI" are ready
    When I skip the Setup and confirm
    And I open "Settings" in the sidebar
    And I open the "Agents & CLIs" settings tab
    Then Agents & CLIs lists Claude Code, Codex CLI, Grok Build, GitHub CLI, GitLab CLI and Git, each with a status
    And the orchestrator in Agents & CLIs is "Claude Code"
    When I choose "Codex CLI" as the orchestrator in Agents & CLIs
    Then the orchestrator in Agents & CLIs is "Codex CLI"
    When I restart the app
    And I open "Settings" in the sidebar
    And I open the "Agents & CLIs" settings tab
    Then the orchestrator in Agents & CLIs is "Codex CLI"

  @C14
  Scenario: Execution › Engine refuses an insecure remote and this computer keeps the engine
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    And I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I open the engine connection page
    And I choose the remote engine "http://192.168.1.10:7300" on the connection page
    And I save the engine connection
    Then the connection page refuses the address as insecure
    And the connection page offers to allow an insecure connection
    And the connection page says this computer runs the engine

  # C15 sets 9: the machine profile never proposes more than 6 (machine-profile.js MAX_RUNS), so the value
  # is a manual one on any machine (3 was this machine's own proposal, and stayed "auto")
  @C15 @C18
  Scenario: Concurrent runs set by hand and the run switches survive a restart
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    And I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I set the maximum concurrent runs to 9
    Then the machine profile is in manual state
    When I open the "Interface" settings tab
    And I turn off the "Open the run on start" switch
    And I turn off the "Confirm before stopping" switch
    And I open the "Notifications" settings tab
    And I turn off the "Notify on run status changes" switch
    And I restart the app
    And I open "Settings" in the sidebar
    And I open the "Interface" settings tab
    Then the "Open the run on start" switch is turned off
    And the "Confirm before stopping" switch is turned off
    When I open the "Notifications" settings tab
    Then the "Notify on run status changes" switch is turned off
    When I open the "Execution" settings tab
    Then the maximum concurrent runs is 9
    And the machine profile is in manual state
    When I go back to auto in the machine profile
    Then the machine profile is in auto state

  @C16 @C19
  Scenario: The base check is off by default and the control channel turned off stays off after a restart
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    And I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    Then the red-base choice offers "Off", "Issue only" and "Issue + fix item", with "Off" selected
    And the base check help mentions "off by default"
    And the workspace's control endpoint file gives a 127.0.0.1 address and a token
    When I open the "Advanced" settings tab
    And I turn off the "Allow outside sessions to control this app" switch
    Then the workspace has no control endpoint file
    When I restart the app
    And I open "Settings" in the sidebar
    And I open the "Advanced" settings tab
    Then the "Allow outside sessions to control this app" switch is turned off
    And the workspace has no control endpoint file
    And the control channel status shows no port

  @C17 @C20
  Scenario: Night watch: retry on and skip off by default, saved permissions survive a restart, limits for tonight
    Given the app is open on a new workspace
    When I skip the Setup and confirm
    And I open "Night watch" in the sidebar
    Then the permission "Retry a failed roadmap item" is ticked
    And the permission "Skip an item" is not ticked
    When I tick the permission "Skip an item"
    And I save the permissions
    And I restart the app
    And I open "Night watch" in the sidebar
    Then the permission "Skip an item" is ticked
    And the permission "Retry a failed roadmap item" is ticked
    When I start turning the Night watch on
    And I expand all limits to "×2"
    Then the limits tonight say "×2 tonight"
    And the limits tonight warn "No nightly budget: nothing caps tonight's spending"
