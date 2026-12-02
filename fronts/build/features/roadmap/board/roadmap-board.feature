@screen-roadmap-board
Feature: Roadmap › Board: its header, filters, alerts, chips and the ⋮ menu
  The demo project's roadmap (scripts/screenshot.js demoRoadmap): stage 1 "Stability first" is done
  (its run is months old); stage 2 "Tonight" has a running run (#16 "Keyboard focus is lost after
  closing a dialog", in code review for 52 minutes), a run waiting at a gate (#15), a failed run
  (#13 "Run reports"), a start refused before any run (#14 "Workspace safety and recovery") and two
  items done a few hours ago (#9, #12); stages 3 to 5 are planned. Its 10 items all run the
  software-development-local-hero workflow except stage 4 (test-batch) and stage 5
  (software-development).

  # ---- #266: readable statuses, the run chip on the roadmap card ---------------------------------------

  @issue-266
  Scenario: A running roadmap item shows the run chip with a pulsing "Running" and opens its run
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows a run chip reading "Running"
    And the run chip of the roadmap item "Keyboard focus is lost after closing a dialog" names the workflow "Software development local hero"
    And the "Running" status of the roadmap item "Keyboard focus is lost after closing a dialog" pulses
    When I click the run chip of the roadmap item "Keyboard focus is lost after closing a dialog"
    Then the run screen shows the run "run00016"

  @issue-266
  Scenario: A failed run links to its run, a start that failed before any run offers Retry and Skip instead
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Run reports" shows a run chip reading "Failed"
    And the roadmap item "Workspace safety and recovery" shows the status "Failed to start"
    And the status of the roadmap item "Workspace safety and recovery" is not a link
    And the roadmap item "Workspace safety and recovery" shows the error "already has work from a cancelled run"
    And the roadmap item "Workspace safety and recovery" offers Retry and Skip, enabled
    When I click the run chip of the roadmap item "Run reports"
    Then the run screen shows the run "run00013"

  @issue-266
  Scenario: Statuses read as words on the roadmap and in the run list, their ids kept aside
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then every status on the roadmap reads as a capitalised label, not its id
    When I open "Runs" in the sidebar
    And I search the runs for "run00013"
    Then the run list row of "run00013" shows the status "Failed" with the id "failed"

  # ---- #267: "+n done" expands only its own stage ------------------------------------------------------

  @issue-267
  Scenario: The green "+2 done" chip of a stage shows its done items without switching the roadmap to All
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then stage 2 offers the chip "+2 done", folded
    When I click the done chip of stage 2
    Then stage 2 offers the chip "Hide 2 done", expanded
    And stage 2 shows 2 done items
    And the roadmap's item switch is on "Planned"
    And the roadmap does not show the done item "Crash when the workspace folder is renamed"
    When I click the done chip of stage 2
    Then stage 2 offers the chip "+2 done", folded
    And stage 2 shows 0 done items

  @issue-267
  Scenario: Expanding one stage's done items leaves the other stages folded
    Given the app is open
    And stage 3 of the roadmap also has an item done tonight
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then stage 3 offers the chip "+1 done", folded
    When I click the done chip of stage 2
    Then stage 2 shows 2 done items
    And stage 3 offers the chip "+1 done", folded
    And stage 3 shows 0 done items

  # ---- #268: date filter, Planned | All, infinite scroll, the header count -----------------------------
  # Assumption: an item's date is its run's (planned items without a run always pass the date filter);
  # stage 1's run is months old, so only Total reaches it.

  @issue-268
  Scenario: The roadmap opens on the planned work of the last 24 hours
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap's date filter is "Last 24 hours"
    And the roadmap's date filter offers "Last 24 hours", "Last 2 days", "Last 3 days", "Last week", "Last 15 days", "Last month" and "Total"
    And the roadmap's item switch is on "Planned"
    And the roadmap offers no "Show all" checkbox
    And the roadmap header counts the items shown out of all, for "last 24 hours"
    And the roadmap shows the running item "Keyboard focus is lost after closing a dialog"
    And the roadmap does not show the done item "Export a run report as Markdown"

  @issue-268
  Scenario: All shows the done and skipped items, Total reaches older work, Planned hides them again
    Given the app is open
    And the roadmap item "Dark scrollbars in the terminal dock" was skipped
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap does not show the skipped item "Dark scrollbars in the terminal dock"
    When I switch the roadmap to "All"
    Then the roadmap shows the done item "Export a run report as Markdown"
    And the roadmap does not show the done item "Crash when the workspace folder is renamed"
    When I set the roadmap's date filter to "Last week"
    Then the roadmap header counts the items shown out of all, for "last week"
    When I set the roadmap's date filter to "Total"
    Then the roadmap shows the done item "Crash when the workspace folder is renamed"
    And the roadmap shows the skipped item "Dark scrollbars in the terminal dock"
    When I switch the roadmap to "Planned"
    Then the roadmap does not show the done item "Crash when the workspace folder is renamed"
    And the roadmap does not show the skipped item "Dark scrollbars in the terminal dock"

  @issue-268
  Scenario: A long roadmap loads more items as I scroll, with a "Loading…" row
    Given the app is open
    And the roadmap has a stage of 200 planned items
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap shows fewer than 200 items at first
    When I scroll the roadmap to its end until nothing more loads
    Then a "Loading…" row showed while more items came
    And the roadmap shows as many items as its header counts

  # ---- #269: the bar's state dot, Pause and Stop icons, the ⋮ menu, the filter row -------------------
  # The demo roadmap is paused by a refused start (a failure); the running one is set simulated, its
  # refused item skipped, so nothing real starts.

  @issue-269
  Scenario: A running roadmap shows a pulsing "Running" dot before its name, with Pause and Stop
    Given the app is open
    And the roadmap is running as a simulation
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap bar's state dot is "running" and reads "Running"
    And the roadmap bar's state dot pulses
    And the roadmap bar draws no state dot and keeps "Roadmap" for assistive technology
    And the roadmap bar offers "Pause" with a pause icon
    And the roadmap bar's "Pause" button is amber
    And the roadmap bar offers "Stop" with a stop icon
    And the roadmap bar's "Stop" button is red
    When I click "Stop" on the roadmap bar
    Then the confirm dialog asks before it stops, with a "Stop" button
    When I press Cancel in the confirm dialog
    Then the roadmap bar's state dot is "running" and reads "Running"

  @issue-269
  Scenario: Clear lives in the roadmap's ⋮ menu, which the keyboard opens and Escape closes
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap bar's state dot is "paused-failed" and reads "Paused"
    And the roadmap bar offers no "Clear" button of its own
    And the roadmap's ⋮ menu button ends the roadmap bar
    When I open the roadmap's ⋮ menu with the keyboard
    Then the roadmap's menu offers "Simulated", focused
    When I press Escape
    Then the roadmap's menu is closed, its ⋮ button focused
    When I open the roadmap's ⋮ menu
    And I choose "Clear" in the roadmap's menu
    Then the confirm dialog is titled "Clear the roadmap" with a "Clear" button
    When I press Cancel in the confirm dialog
    Then the roadmap shows at least 2 stages

  @issue-269
  Scenario: The roadmap's filters sit on one filter row under the bar
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap's filter row holds the epic filter, the Planned and All switch, the date filter and "Group by epic"
    And the roadmap bar holds none of the filters
    And the filter row is under the roadmap bar

  # ---- #270: the alerts at the top of the page ------------------------------------------------------
  # The demo workspace has an error (the roadmap paused: "Could not start #14: …") and an info (2 commits
  # merged locally, not pushed); errors come first.

  @issue-270
  Scenario: With several alerts the roadmap's error shows first, the arrows go to the next one
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the alerts are at the top of the page, above the filter row
    And the alerts show alert 1 of at least 2
    And the shown alert is at level "error" and says "Could not start #14"
    And the shown alert offers "Retry" and "Skip"
    When I show the next alert
    Then the alerts show alert 2 of at least 2
    And the shown alert is not at level "error"
    When I show the previous alert
    Then the alerts show alert 1 of at least 2
    And the shown alert is at level "error" and says "Could not start #14"

  @issue-270
  Scenario: The Board's "Not pushed" info alert opens the push dialog
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Board as a kanban
    Then the alerts are at the top of the page, above the filter row
    When I show the alert "Not pushed"
    Then the shown alert is at level "info" and says "Not pushed"
    When I click "Push…" in the shown alert
    Then the push dialog opens, titled "Push 2 commits to origin/main"

  # ---- #750: the Roadmap header in four bands -------------------------------------------------------------
  # One card with four bands, separated by dividers: the state and the actions; the numbers (Stages, Left,
  # Forecast, Spent); the activity, only while a background task (the base check) runs; the view and its
  # filters. The demo roadmap is paused by a refused start (#14), so it offers Resume; stages 2 to 5 have
  # work left; tonight's runs already spent money; nothing runs in the background (no base check).
  # Assumptions: the pill reads the app's existing state labels ("Paused by a failure", "Running",
  # "Paused"); the Simulated switch is a checkbox entry of the ⋮ menu; the Releases filter only shows once
  # the project has shipped releases, so the view band is checked without it here; the base check runs a
  # suite of about 90 seconds (on a suite slot of the scenario's own), long enough to see it running.

  @issue-750
  Scenario: The Roadmap's header shows the state, the numbers and the view in their bands, with no activity when nothing runs
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap header shows its bands in order: state and actions, numbers, view and filters
    And the roadmap header shows no activity band
    And the roadmap's state pill reads "Paused by a failure"
    And the roadmap header's controls are "Resume", "Stop" and the ⋮ menu, in that order
    And the roadmap header offers no "Simulated" checkbox outside its ⋮ menu
    And the roadmap header's numbers are "Left", "Forecast", "Spent" and "Stages", in equal columns, each with its value
    And the "Left" number of the roadmap header says "in 4 stages"
    And the "Spent" number of the roadmap header says "so far"
    And the roadmap's view band holds the date filter, the Planned and All switch and "Group by epic" on its left, and the item count on its right
    And the roadmap's date filter is "Last 24 hours"
    And the roadmap header counts the items shown out of all, for "last 24 hours"
    When I open the roadmap's ⋮ menu
    Then the roadmap's menu offers the "Simulated" switch

  @issue-750
  Scenario: A running roadmap shows a "Running" pill with Pause, Stop and ⋮; once paused, Resume, Stop and ⋮
    Given the app is open
    And the roadmap is running as a simulation
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap's state pill reads "Running"
    And the roadmap header's controls are "Pause", "Stop" and the ⋮ menu, in that order
    When I click "Pause" on the roadmap bar
    And I choose "Pause now" in the pause menu
    Then the roadmap's state pill reads "Paused"
    And the roadmap header's controls are "Resume", "Stop" and the ⋮ menu, in that order

  @issue-750
  Scenario: While the base check runs, the activity band names it with its start and commit, and "View terminal" opens its log
    Given the app is open with the machine's suite slot free
    And the base check is set to "Issue + fix item"
    And the demo project is a git repository on the base "main" whose suite runs for a while
    When a merge into the base "main" starts the base check
    And I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap header shows its bands in order: state and actions, numbers, activity, view and filters
    And the roadmap's activity band names "Base check", running since a time on the base's commit
    And the roadmap's activity band offers "View terminal" and no "Live terminal" or "↗" button
    When I click "View terminal" in the roadmap's activity band
    Then a read-only terminal tab opens for "Base check"
    And the terminal shows "npm test"

  # ---- #491: the live refresh keeps my place ----------------------------------------------------------
  # The demo run "run00016" is running, so the Roadmap refreshes while it is open. A long stage of
  # planned items (#1001…) gives the page room to scroll; an issue appended to one of them outside the
  # app (as #287) makes the screen refresh. The refreshed card is the same element on the page (updated
  # in place, not drawn again) and the page does not jump back to the top.

  @issue-491
  Scenario: While a run is active, a refresh updates a row in place and keeps my scroll position
    Given the app is open
    And the roadmap has a stage of 40 planned items
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows a run chip reading "Running"
    When I scroll the roadmap down to the item "Planned item 1030"
    And I note where the roadmap item "Planned item 1030" is on the screen
    And the issue "Appended from elsewhere" is added to the roadmap item "Planned item 1030" outside the app
    Then the roadmap item "Planned item 1030" shows "Appended from elsewhere"
    And the roadmap item "Planned item 1030" was updated in place
    And the roadmap item "Planned item 1030" has not moved on the screen
