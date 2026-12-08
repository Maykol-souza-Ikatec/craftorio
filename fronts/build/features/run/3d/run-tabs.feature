@issue-410
@screen-run-3d
Feature: The Run screen's tabs
  Summary, Artifacts, Sessions, Events, Chat and 3D are the Run screen's one tab row (#407), above
  the fail, pause and gate banners, and the run chat shows the same row in the same place, so
  switching between Chat and the other tabs never moves it. The run's actions sit on that row on the
  right; a live run without a chain offers "+ When it finishes…" there, and no "Chain" banner is
  shown. A run opens on its Artifacts tab.

  # Slow simulated turns (#368) keep the run live (status running) while the row is read.
  # #407: one tab row (Summary · Artifacts · Sessions · Events · Chat · 3D, a single tablist whose tabs
  # each control their tabpanel) replaces Chat | Details | 3D and Details' side tabs; a run still opens
  # on Artifacts. The Run header's breadcrumb "Runs › feature · #1 …" leads back to the Runs list
  # (Workflows › Runs); Events is a table with type chips, a search and "showing N of M", each row
  # with "View JSON". The Start panel's default workflow is feature (features/support/workflows.js).
  @issue-407
  Scenario: A live run opens on Artifacts with the tab row first and the run's actions on it
    Given the app is open with slow simulated turns
    When I start a simulated run with the task "Add a /health endpoint"
    And an agent's turn of the run is under way
    Then the Run screen has one tab row "Summary · Artifacts · Sessions · Events · Chat · 3D", each tab controlling its panel
    And the "Artifacts" tab of the run is selected
    And the run's tab row offers "Ask the supervisor", "Watch" and "Open in Analytics" on the right of the tabs
    And the run's tab row offers "+ When it finishes…"
    And the Run screen shows no "Chain" banner
    And the run's breadcrumb starts with "Runs › feature · #"
    When I open the run's "Events" tab
    Then the run's events table offers the type chips "Steps · Sessions · Logs · Actions", a search and how many events it shows, each row with View JSON
    When I open "Runs" from the run's breadcrumb
    Then the Workflows screen is on its "Runs" tab

  @issue-407
  Scenario: Switching between Chat and Artifacts keeps the tab row in the same place
    Given the app is open
    When I start a simulated run with the task "Add a /health endpoint"
    Then the run is running
    When I note where the run's tab row is
    And I open the run's "Chat" tab
    Then the "Chat" tab of the run is selected
    And the Run screen has one tab row "Summary · Artifacts · Sessions · Events · Chat · 3D", each tab controlling its panel
    And the run's tab row has not moved
    When I open the run's "Artifacts" tab
    Then the "Artifacts" tab of the run is selected
    And the run's tab row has not moved

  # Without WebGL or the 3D bundle the 3D tab is disabled and says why: the step accepts that instead
  @issue-407
  Scenario: The 3D tab opens the 3D view, and closing it returns to the tab it came from
    Given the app is open
    When I start a simulated run with the task "Add a /health endpoint"
    Then the run is running
    When I open the run's "Chat" tab
    And I open the run's 3D tab, or it says why it is unavailable
    And I close the run's 3D view if it opened
    Then the "Chat" tab of the run is selected
    And the Run screen has one tab row "Summary · Artifacts · Sessions · Events · Chat · 3D", each tab controlling its panel
