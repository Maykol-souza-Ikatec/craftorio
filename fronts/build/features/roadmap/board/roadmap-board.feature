@screen-roadmap-board
Feature: Roadmap › Board: its header, filters, alerts, chips and the ⋮ menu
  The demo project's roadmap (scripts/screenshot.js demoRoadmap): stage 1 "Stability first" is done
  (its run is months old); stage 2 "Tonight" has a running run (#16 "Keyboard focus is lost after
  closing a dialog", in code review for 52 minutes), a run waiting at a gate (#15), a failed run
  (#13 "Run reports"), a start refused before any run (#14 "Workspace safety and recovery") and two
  items done a few hours ago (#9, #12); stages 3 to 5 are planned. Its 10 items all run the
  software-development-local-hero workflow except stage 4 (test-batch) and stage 5
  (software-development).

  # ---- #268 #269 #750 #266: what the Roadmap opens on --------------------------------------------------
  # #268: an item's date is its run's (planned items without a run always pass the date filter); stage 1's
  # run is months old, so only Total reaches it. #750: one header card with four bands, separated by
  # dividers: the state and the actions; the numbers (Stages, Left, Forecast, Spent); the activity, only
  # while a background task (the base check) runs; the view and its filters. The demo roadmap is paused by a
  # refused start (#14), so it offers Resume; stages 2 to 5 have work left; tonight's runs already spent
  # money. Assumptions: the pill reads the app's existing state labels; the Simulated switch is a checkbox
  # entry of the ⋮ menu; the Releases filter only shows once the project has shipped releases.
  # #405: the numbers say which is a total and which is left: "Planned" (what is left, in 4 stages), "Done",
  # "Forecast" and "Spent" (an amount with its unit); no "Stages" total next to "Left".
  @issue-266 @issue-268 @issue-269 @issue-750 @issue-405
  Scenario: The roadmap opens on the planned work of the last 24 hours, its header in bands, its filters on one row, its statuses as words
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
    And the roadmap's filter row holds the epic filter, the Planned and All switch, the date filter and "Group by epic"
    And the roadmap bar holds none of the filters
    And the filter row is under the roadmap bar
    And the roadmap header shows its bands in order: state and actions, numbers, view and filters
    And the roadmap header shows no activity band
    And the roadmap's state pill reads "Paused by a failure"
    And the roadmap header's controls are "Resume", "Stop" and the ⋮ menu, in that order
    And the roadmap header offers no "Simulated" checkbox outside its ⋮ menu
    And the roadmap header's numbers are "Planned", "Done", "Forecast" and "Spent", in equal columns, each with its value
    And the "Planned" number of the roadmap header says "in 4 stages"
    And the "Spent" number of the roadmap header says "so far"
    And the "Spent" number of the roadmap header shows an amount with its unit
    And the roadmap's view band holds the date filter, the Planned and All switch and "Group by epic" on its left, and the item count on its right
    And every status on the roadmap reads as a capitalised label, not its id
    When I open the roadmap's ⋮ menu
    Then the roadmap's menu offers the "Simulated" switch
    When I press Escape
    And I open "Runs" in the sidebar
    And I search the runs for "run00013"
    Then the run list row of "run00013" shows the status "Failed" with the id "failed"

  # ---- #405: the header of an empty roadmap and of a finished one ------------------------------------------
  # Until #405 an empty or finished roadmap read "Stages 1" (a total) next to "Left 0 items in 0 stages", with a
  # bare "—" for the Forecast; the Product Owner proposal was an unlabelled field folded at the page end, and the
  # page's action was "New issue…". Assumptions: the proposal button sits in the header's state band, next to
  # the ⋮ menu; "Plan Backlog issues" is the header's primary action while the roadmap has no stage.
  # Budget (e2e-suites.json, build/roadmap-board): scenarios raised 13 -> 15 for #405: an empty roadmap and a
  # finished one are two starting states no scenario of the suite reaches (the demo roadmap has planned and
  # running work). stepDefinitions raised 118 -> 124: +6 new phrases (no existing phrase empties or finishes the
  # roadmap, reads a header number's value or its unit, names the header's primary action or checks the proposal
  # drawer's labelled field); "I click {string} on the roadmap bar" and the header's numbers steps are reused.
  @issue-405
  Scenario: An empty roadmap's header says nothing is planned, offers "Plan Backlog issues", and asks the Product Owner for a proposal in a drawer whose field has a label
    Given the app is open
    And the roadmap has no stages
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap header's numbers are "Planned", "Done", "Forecast" and "Spent", in equal columns, each with its value
    And the "Planned" number of the roadmap header is "0"
    And the "Forecast" number of the roadmap header is "No planned items"
    And the "Spent" number of the roadmap header shows an amount with its unit
    And the roadmap header's primary action is "Plan Backlog issues"
    And the roadmap bar offers no "New issue…" button of its own
    When I click "Ask the Product Owner for a proposal" on the roadmap bar
    Then the proposal drawer opens, its field named by a visible label, with "Replace the roadmap" and "Add to roadmap"

  @issue-405
  Scenario: A finished roadmap's header says nothing is planned and counts the done items with their stages
    Given the app is open
    And the roadmap is finished, with 2 done items in 1 stage
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap's state pill reads "Done"
    And the "Planned" number of the roadmap header is "0"
    And the "Done" number of the roadmap header is "2"
    And the "Done" number of the roadmap header says "in 1 stage"
    And the "Forecast" number of the roadmap header is "No planned items"
    And the "Spent" number of the roadmap header shows an amount with its unit

  # ---- #266 #270 #269: the run chips, the alerts at the top, Clear in the ⋮ menu ---------------------------
  # The demo workspace has an error (the roadmap paused: "Could not start #14: …") and an info (2 commits
  # merged locally, not pushed); errors come first.
  @issue-266 @issue-269 @issue-270
  Scenario: The alerts show the roadmap's error first, Clear lives in the ⋮ menu, and the run chips read Running or Failed and open their runs
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Run reports" shows a run chip reading "Failed"
    And the roadmap item "Workspace safety and recovery" shows the status "Failed to start"
    And the status of the roadmap item "Workspace safety and recovery" is not a link
    And the roadmap item "Workspace safety and recovery" shows the error "already has work from a cancelled run"
    And the roadmap item "Workspace safety and recovery" offers Retry and Skip, enabled
    And the alerts are at the top of the page, above the filter row
    And the alerts show alert 1 of at least 2
    And the shown alert is at level "error" and says "Could not start #14"
    And the shown alert offers "Retry" and "Skip"
    When I show the next alert
    Then the alerts show alert 2 of at least 2
    And the shown alert is not at level "error"
    When I show the previous alert
    Then the alerts show alert 1 of at least 2
    And the shown alert is at level "error" and says "Could not start #14"
    And the roadmap bar's state dot is "paused-failed" and reads "Paused"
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
    And the roadmap item "Keyboard focus is lost after closing a dialog" shows a run chip reading "Running"
    And the run chip of the roadmap item "Keyboard focus is lost after closing a dialog" names the workflow "Software development local hero"
    And the "Running" status of the roadmap item "Keyboard focus is lost after closing a dialog" pulses
    When I click the run chip of the roadmap item "Run reports"
    Then the run screen shows the run "run00013"
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I click the run chip of the roadmap item "Keyboard focus is lost after closing a dialog"
    Then the run screen shows the run "run00016"

  # ---- #267 #268: "+n done" expands only its own stage; All, Total and Planned ---------------------------
  @issue-267 @issue-268
  Scenario: A stage's "+n done" chip shows its own done items only, without switching to All; All, Total and Planned show and hide the done and skipped items
    Given the app is open
    And stage 3 of the roadmap also has an item done tonight
    And the roadmap item "Dark scrollbars in the terminal dock" was skipped
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then stage 2 offers the chip "+2 done", folded
    And stage 3 offers the chip "+1 done", folded
    And the roadmap does not show the skipped item "Dark scrollbars in the terminal dock"
    When I click the done chip of stage 2
    Then stage 2 offers the chip "Hide 2 done", expanded
    And stage 2 shows 2 done items
    And stage 3 offers the chip "+1 done", folded
    And stage 3 shows 0 done items
    And the roadmap's item switch is on "Planned"
    And the roadmap does not show the done item "Crash when the workspace folder is renamed"
    When I click the done chip of stage 2
    Then stage 2 offers the chip "+2 done", folded
    And stage 2 shows 0 done items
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

  # ---- #269 #750: a running roadmap ----------------------------------------------------------------------
  # The running roadmap is set simulated, its refused item skipped, so nothing real starts.
  @issue-269 @issue-750
  Scenario: A running roadmap shows a pulsing "Running" dot and pill with Pause, Stop and ⋮; Stop asks first; once paused, Resume, Stop and ⋮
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
    And the roadmap's state pill reads "Running"
    And the roadmap header's controls are "Pause", "Stop" and the ⋮ menu, in that order
    When I click "Stop" on the roadmap bar
    Then the confirm dialog asks before it stops, with a "Stop" button
    When I press Cancel in the confirm dialog
    Then the roadmap bar's state dot is "running" and reads "Running"
    When I click "Pause" on the roadmap bar
    And I choose "Pause now" in the pause menu
    Then the roadmap's state pill reads "Paused"
    And the roadmap header's controls are "Resume", "Stop" and the ⋮ menu, in that order

  # ---- #268: infinite scroll ------------------------------------------------------------------------------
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

  # ---- #270: the Board's info alert -----------------------------------------------------------------------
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

  # ---- #750: the activity band -----------------------------------------------------------------------------
  # The base check runs a suite of about 90 seconds (on a suite slot of the scenario's own), long enough to
  # see it running.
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

  # #481: the refresh keeps the keyboard focus too. A stage drawn the same keeps its element, and it is
  # never taken out of the page meanwhile (an element taken out loses the focus, even when put back):
  # the ⋮ button of stage 3, focused with the keyboard, still has the focus after a refresh that changed
  # another stage.
  @issue-481
  Scenario: While a run is active, a refresh that changed another stage keeps the keyboard focus on a stage's ⋮ button
    Given the app is open
    And the roadmap has a stage of 3 planned items
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows a run chip reading "Running"
    When I put the keyboard focus on the stage actions button of stage 3
    And the issue "Appended from elsewhere" is added to the roadmap item "Planned item 1001" outside the app
    Then the roadmap item "Planned item 1001" shows "Appended from elsewhere"
    And the stage actions button of stage 3 still has the keyboard focus
