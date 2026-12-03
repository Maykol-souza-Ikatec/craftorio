@screen-roadmap-items
Feature: Roadmap › Items: a card's timer, meters, mode, stations and the Oracle
  The demo project's roadmap (scripts/screenshot.js demoRoadmap): stage 1 "Stability first" is done
  (its run is months old); stage 2 "Tonight" has a running run (#16 "Keyboard focus is lost after
  closing a dialog", in code review for 52 minutes), a run waiting at a gate (#15), a failed run
  (#13 "Run reports"), a start refused before any run (#14 "Workspace safety and recovery") and two
  items done a few hours ago (#9, #12); stages 3 to 5 are planned. Its 10 items all run the
  software-development-local-hero workflow except stage 4 (test-batch) and stage 5
  (software-development).

  # ---- #272: the live run timer, a fix round ------------------------------------------------------------
  # The fix round is reached by appending a code review → develop return to the running demo run's
  # events (as the engine records it), then reloading the app.

  @issue-272
  Scenario: A running item shows a live timer in its Time line, within its estimate
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows a run timer in its Time line
    And the run timer of the roadmap item "Keyboard focus is lost after closing a dialog" reads about 52 minutes
    And the run timer of the roadmap item "Keyboard focus is lost after closing a dialog" ticks
    And the run timer of the roadmap item "Keyboard focus is lost after closing a dialog" is coloured "ok"

  @issue-272
  Scenario: A run far past its estimate shows its timer as over
    Given the app is open
    And the running demo run "run00016" started 400 minutes ago
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the run timer of the roadmap item "Keyboard focus is lost after closing a dialog" is coloured "over"

  @issue-272
  Scenario: A run sent back from review to develop shows a fix round, same run, no progress drop
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I note the progress of the roadmap item "Keyboard focus is lost after closing a dialog"
    And the running demo run "run00016" goes back from code review to develop
    And I reload the app
    And I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows "round 2"
    And the run chip of the roadmap item "Keyboard focus is lost after closing a dialog" still opens the run "run00016"
    And the progress of the roadmap item "Keyboard focus is lost after closing a dialog" has not dropped

  # ---- #279: "Update the app after this" ----------------------------------------------------------------
  # Only offered when applying merged fixes to the app applies; the demo project is not this app's
  # repository, so no card offers it, even with Self-healing on.

  @issue-279
  Scenario: A roadmap item does not offer "Update the app after this" when no project is this app's repository
    Given the app is open
    And the roadmap has a stage of 2 planned items
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I turn Self-healing on
    And I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Planned item 1001" offers no "Update the app after this" switch
    And the roadmap item "Keyboard focus is lost after closing a dialog" offers no "Update the app after this" switch

  # ---- #271: Ask the Oracle about a failed item ------------------------------------------------------
  # Simulation only: the scenario checks the drawer, its context chip and the prefilled question, never
  # an answer (nothing is sent).

  @issue-271
  Scenario: A failed roadmap item asks the Oracle about its run, with the question prefilled
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Run reports" offers Retry and Skip, and "Ask the Oracle about this failure" in its open row
    When I click "Ask the Oracle about this failure" on the roadmap item "Run reports"
    Then the Oracle drawer opens
    And the Oracle's context chip names the run of the roadmap item "Run reports"
    And the Oracle is asked "What happened to this run, and what should I do: retry, resume from a step, skip or fix something first?"

  @issue-271
  Scenario: A running roadmap item does not offer to ask the Oracle about a failure
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows a run chip reading "Running"
    And the roadmap item "Keyboard focus is lost after closing a dialog" offers no "Ask the Oracle about this failure" button

  # ---- #282: the item card's bands, its Workflow band and pipeline, the stage actions menu -------------
  # "Dark scrollbars in the terminal dock" (#10) is planned in Validated mode on the software-development
  # workflow (its owner's gate is "Your check"); "Keyboard focus is lost after closing a dialog" (#16)
  # runs in Automatic mode, in code review. Stage 3 is "Reports and health", planned, with no cut line.

  @issue-282
  Scenario: A running item shows its issues, its cost and time meters, one status block and its pipeline
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows its issues, its cost and time meters and one status block
    And the issues footer of the roadmap item "Keyboard focus is lost after closing a dialog" counts "1 issue"
    And the Workflow band of the roadmap item "Keyboard focus is lost after closing a dialog" names the workflow "Software development local hero"
    And the roadmap item "Keyboard focus is lost after closing a dialog" is in "Automatic" mode
    And the pipeline of the roadmap item "Keyboard focus is lost after closing a dialog" shows done stations, then one running station
    And the pipeline of the roadmap item "Keyboard focus is lost after closing a dialog" shows no "Your check" station

  @issue-282
  Scenario: Switching a planned item between Validated and Automatic adds and removes "Your check", saved at once
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Dark scrollbars in the terminal dock" is in "Validated" mode
    And the pipeline of the roadmap item "Dark scrollbars in the terminal dock" shows the "Your check" station, waiting for me
    When I switch the roadmap item "Dark scrollbars in the terminal dock" to "Automatic" mode
    Then the pipeline of the roadmap item "Dark scrollbars in the terminal dock" shows no "Your check" station
    When I reload the app
    And I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Dark scrollbars in the terminal dock" is in "Automatic" mode
    And the pipeline of the roadmap item "Dark scrollbars in the terminal dock" shows no "Your check" station
    When I switch the roadmap item "Dark scrollbars in the terminal dock" to "Validated" mode
    Then the pipeline of the roadmap item "Dark scrollbars in the terminal dock" shows the "Your check" station, waiting for me

  # ---- #285: no "Update the app after this" switch ------------------------------------------------------

  @issue-285
  Scenario: No roadmap item shows an "Update the app after this" control, even with Self-healing on
    Given the app is open
    And the roadmap has a stage of 2 planned items
    When I open "Settings" in the sidebar
    And I open the "Execution" settings tab
    And I turn Self-healing on
    And I open "Backlog" in the sidebar
    And I open the Roadmap
    Then no roadmap item shows an "Update the app after this" control

  # ---- #614: a cleanly merged item's Merge station reads done -------------------------------------------
  # "Add a /health endpoint" (#9) is one of tonight's done items: its run merged with no merge conflict to
  # resolve, so no step of the Merge station ran.

  @issue-614
  Scenario: A finished item that merged cleanly shows its Merge station as done
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I click the done chip of stage 2
    Then the pipeline of the done roadmap item "Add a /health endpoint" shows its "Merge" station as done

  # ---- #615: a running item's cost meter follows its run --------------------------------------------------
  # The demo run "run00016" (#16) is in code review; a reviewer session's cost is appended to its events
  # (as the engine records it) while the Roadmap is open, with no reload.

  @issue-615
  Scenario: A running item's cost meter shows a new session cost of its run without reloading
    Given the app is open with costs shown in dollars
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I note the cost meter of the roadmap item "Keyboard focus is lost after closing a dialog"
    And the running demo run "run00016" records a session cost of 2.50 dollars
    Then the cost meter of the roadmap item "Keyboard focus is lost after closing a dialog" grows by 2.50 dollars without a reload
