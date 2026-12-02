@screen-roadmap-stage-actions
Feature: Roadmap › Stage actions: the stage's ⋮ menu, Disable, Move, Remove and Undo
  The demo project's roadmap (scripts/screenshot.js demoRoadmap): stage 1 "Stability first" is done
  (its run is months old); stage 2 "Tonight" has a running run (#16 "Keyboard focus is lost after
  closing a dialog", in code review for 52 minutes), a run waiting at a gate (#15), a failed run
  (#13 "Run reports"), a start refused before any run (#14 "Workspace safety and recovery") and two
  items done a few hours ago (#9, #12); stages 3 to 5 are planned. Its 10 items all run the
  software-development-local-hero workflow except stage 4 (test-batch) and stage 5
  (software-development).

  @issue-282
  Scenario: A stage's actions live in its ⋮ menu, which the keyboard opens and Escape closes
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then stage 3 offers no "Run this stage" button outside its stage actions menu
    When I open the stage actions menu of stage 3 with the keyboard
    Then the stage actions menu's first entry is focused
    And the stage actions menu offers "Release after this stage"
    And the stage actions menu offers "Run this stage"
    And the stage actions menu offers "Disable"
    When I press Escape
    Then the stage actions menu of stage 3 is closed, its ⋮ button focused

  # ---- #284: disable a stage ----------------------------------------------------------------------------

  @issue-284
  Scenario: Disabling a stage keeps it in place with a "Disabled" badge, and Enable brings it back
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the stage actions menu of stage 3
    Then the stage actions menu entry "Disable" is the stage toggle
    When I choose "Disable" in the stage actions menu
    Then stage 3 is shown as disabled
    When I open the stage actions menu of stage 3
    Then the stage actions menu offers "Run this stage", disabled
    And the stage actions menu offers "Enable"
    And the stage actions menu entry "Enable" is the stage toggle
    When I choose "Enable" in the stage actions menu
    Then stage 3 is not shown as disabled

  @issue-284
  Scenario: A disabled stage keeps its place, its number and its cards, also after a reload
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the stage actions menu of stage 3
    And I choose "Disable" in the stage actions menu
    Then stage 3 is shown as disabled
    And stage 3 shows 1 item card
    And stage 3 sits between stage 2 and stage 4
    When I reload the app
    And I open "Backlog" in the sidebar
    And I open the Roadmap
    Then stage 3 is shown as disabled
    And stage 3 shows 1 item card
    And stage 3 sits between stage 2 and stage 4

  # ---- #426: Run later / Run earlier pass the stages Planned hides ---------------------------------
  # #748 renamed the entries "Run later" / "Run earlier" to "Move down" / "Move up".
  # Planned hides the finished stages. The scenarios add finished stages (one item each, a copy of one
  # of tonight's done items) to the demo roadmap: stage 3 is "Reports and health", stage 5 then "Test
  # batch" and the last planned stage holds "Dark scrollbars in the terminal dock".

  @issue-426
  Scenario: Run later in Planned moves a stage past the next drawn stage, the hidden finished one keeping its order
    Given the app is open
    And the roadmap has a finished stage "Finished earlier" after stage 3
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap's item switch is on "Planned"
    And stage 4 is not shown
    When I open the stage actions menu of stage 3
    And I choose "Move down" in the stage actions menu
    Then the toast says stage 3 moved down and is stage 5 now
    And stage 5 is the stage "Reports and health"
    And stage 4 sits between stage 2 and stage 5
    When I switch the roadmap to "All"
    Then stage 3 is the stage "Finished earlier"

  @issue-426
  Scenario: Run later on the lowest drawn stage, with finished stages after it, moves it to the end
    Given the app is open
    And the roadmap ends with 2 finished stages
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then stage 6 is not shown
    When I open the stage actions menu of stage 5
    Then the stage actions menu offers "Move down", enabled
    When I choose "Move down" in the stage actions menu
    Then the toast says stage 5 moved down and is stage 7 now
    And stage 7 shows the item "Dark scrollbars in the terminal dock"

  # ---- #748: the stage's ⋮ menu: at once, in place, grouped, and "Remove from roadmap" -------------------
  # The demo roadmap has 5 stages; the long roadmap adds 200 planned stages of one item each (stages 6 to
  # 205). Opening a stage's menu draws nothing else again and moves nothing on the page. The entries of
  # an idle planned stage, in their groups; a refused entry is dimmed, its reason in its tooltip only.
  # Stage 2 "Tonight" holds the running #16 and #15 waiting at a gate, so it cannot be removed.
  # Assumption: the confirm dialog's button is "Remove", and the removed stage's issues stay open in the
  # Backlog (only the roadmap forgets them).

  @issue-748
  Scenario: On a long roadmap a stage's ⋮ menu opens at once in place, its entries grouped, "Remove from roadmap" last
    Given the app is open
    And the roadmap ends with 200 planned stages of one item each
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I scroll the roadmap down to stage 150
    And I note the roadmap's scroll position and where stage 150 is on the screen
    And I open the stage actions menu of stage 150
    Then the stage actions menu of stage 150 is open
    And stage 150 was not drawn again
    And the roadmap has not scrolled and stage 150 has not moved on the screen
    And the stage actions menu shows these groups of entries, divided by lines:
      | Disable, Run this stage      |
      | Stop when finished, Stop now |
      | Release after this stage     |
      | Move up, Move down           |
      | Show the stage on the map, Add note |
      | Remove from roadmap          |
    And the stage actions menu shows no explanation line
    And the stage actions menu does not offer "Move on from this stage"
    And the stage actions menu ends with "Remove from roadmap", shown as a dangerous action

  @issue-748
  Scenario: Remove from roadmap asks first naming the stage and its items, then takes them off the roadmap, the issues kept
    Given the app is open
    And the backlog has the open issues "Tidy the settings page" and "Rename the export button"
    And the roadmap ends with a planned stage "Cleanup" holding the issues "Tidy the settings page" and "Rename the export button"
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the stage actions menu of stage 6
    And I choose "Remove from roadmap" in the stage actions menu
    Then the confirm dialog asks "Remove stage 6 and its 2 items from the roadmap?"
    When I press "Remove" in the confirm dialog
    Then stage 6 is not shown
    And the roadmap no longer shows the item "Tidy the settings page"
    And the roadmap no longer shows the item "Rename the export button"
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    Then the list shows the issue "Tidy the settings page"
    And the list shows the issue "Rename the export button"

  @issue-748
  Scenario: Remove from roadmap is refused on a stage whose item runs, its reason in the tooltip only
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap item "Keyboard focus is lost after closing a dialog" shows a run chip reading "Running"
    When I open the stage actions menu of stage 2
    Then the stage actions menu entry "Remove from roadmap" is refused, with its reason in its tooltip only
    And the stage actions menu shows no explanation line
    When I try "Remove from roadmap" in the stage actions menu
    Then no confirm dialog opens
    And stage 2 is the stage "Tonight"
    And the roadmap shows the item "Keyboard focus is lost after closing a dialog"

  # ---- #131: the stage's ⋮ menu whole inside the window; the "Disabled" badge enables the stage ----------
  # The window is the app's smallest height (700 px); the demo's 5 stages and 6 planned ones added after
  # them make the roadmap scroll. A stage's menu opens below its ⋮ button, or above it when there is no
  # room, and never under the app's header nor past the window's bottom; when neither side holds it, it
  # scrolls, its first entry visible. Stage 3 "Reports and health" is planned and idle, so it can be
  # disabled (#284). The "Disabled" badge of a disabled stage is a button (still
  # data-testid="roadmap-stage-disabled", its text "Disabled"), named "Enable stage N" ("Ativar a etapa N"
  # in pt-BR), doing what the menu's "Enable" does, with the same "Enabled stage N" toast and its Undo.

  @issue-131
  Scenario: A stage's ⋮ menu opened at the bottom of a short window shows whole inside it, its first entry visible
    Given the app is open in a 1400x700 window
    And the roadmap ends with 6 planned stages of one item each
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I scroll the roadmap down to stage 8
    And I scroll the roadmap so the ⋮ button of stage 8 sits at the bottom of the window
    And I open the stage actions menu of stage 8
    Then the stage actions menu of stage 8 is open
    And the stage actions menu lies whole inside the window, below the app's header
    And the stage actions menu's first entry is fully visible

  @issue-131
  Scenario: Clicking the "Disabled" badge of a disabled stage enables it, and Undo disables it again
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the stage actions menu of stage 3
    And I choose "Disable" in the stage actions menu
    Then stage 3 is shown as disabled
    And the "Disabled" badge of stage 3 is a button named "Enable stage 3"
    When I click the "Disabled" badge of stage 3
    Then stage 3 is not shown as disabled
    And a toast says "Enabled stage 3" with an "Undo" button
    When I click "Undo" in the toast
    Then stage 3 is shown as disabled

  @issue-131
  Scenario: The "Disabled" badge is reached with Tab and enables the stage with Enter or Space
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the stage actions menu of stage 3
    And I choose "Disable" in the stage actions menu
    Then stage 3 is shown as disabled
    When I reach the "Disabled" badge of stage 3 with the Tab key
    And I press Enter on the "Disabled" badge of stage 3
    Then stage 3 is not shown as disabled
    And a toast says "Enabled stage 3" with an "Undo" button
    When I click "Undo" in the toast
    Then stage 3 is shown as disabled
    When I reach the "Disabled" badge of stage 3 with the Tab key
    And I press Space on the "Disabled" badge of stage 3
    Then stage 3 is not shown as disabled

  # ---- #136: "Open run" first in a stage's ⋮ menu ---------------------------------------------------------
  # Stage 1 "Stability first" holds one done item (#11) whose run 20260118-120000-demo0011 is months old
  # (the E2E seed writes its summary, demoLocalMerge): its menu starts with "Open run" alone, then a line,
  # then Disable/Enable. The date filter is set to "Total" so the months-old stage is shown. Stage 3
  # "Reports and health" is planned and none of its items has a run: its menu starts with "Disable".

  @issue-136
  Scenario: A stage with a run offers "Open run" first in its ⋮ menu, which opens that run and closes the menu
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I set the roadmap's date filter to "Total"
    And I switch the roadmap to "All"
    And I open the stage actions menu of stage 1
    Then the stage actions menu starts with "Open run", divided by a line from the other entries
    When I choose "Open run" in the stage actions menu
    Then the run screen shows the run "demo0011"
    And the stage actions menu of stage 1 is closed

  @issue-136
  Scenario: A stage whose items have no run offers no "Open run", its ⋮ menu starts with Disable
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the stage actions menu of stage 3
    Then the stage actions menu offers no entry to open a run
    And the stage actions menu's first entry is "Disable"

  @issue-136
  Scenario: Opened with the keyboard, a stage's ⋮ menu focuses "Open run" first and Escape gives the focus back to ⋮
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I set the roadmap's date filter to "Total"
    And I switch the roadmap to "All"
    And I open the stage actions menu of stage 1 with the keyboard
    Then the stage actions menu starts with "Open run", divided by a line from the other entries
    And the stage actions menu's first entry is focused
    When I press Escape
    Then the stage actions menu of stage 1 is closed, its ⋮ button focused

  # ---- #281: Undo a removal, earlier versions ---------------------------------------------------------
  # "Dark scrollbars in the terminal dock" (#10) is the planned item of the demo roadmap's last stage.

  @issue-281
  Scenario: Removing a roadmap item can be undone from its toast
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I remove the roadmap item "Dark scrollbars in the terminal dock"
    Then a toast says "Removed #10 from the roadmap" with an "Undo" button
    And the roadmap no longer shows the item "Dark scrollbars in the terminal dock"
    When I click "Undo" in the toast
    Then the toast says "Restored"
    And the roadmap shows the item "Dark scrollbars in the terminal dock"

  @issue-281
  Scenario: The roadmap's ⋮ menu restores an earlier version
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I remove the roadmap item "Dark scrollbars in the terminal dock"
    Then the roadmap no longer shows the item "Dark scrollbars in the terminal dock"
    When I open the roadmap's ⋮ menu
    And I choose "Restore an earlier version…" in the roadmap's menu
    Then the earlier versions of the roadmap are listed, at least 1
    When I restore the most recent earlier version
    Then the roadmap shows the item "Dark scrollbars in the terminal dock"
