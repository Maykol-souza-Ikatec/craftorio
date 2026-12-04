@screen-roadmap-releases
Feature: Roadmap › Releases: release blocks, cut lines, the summary and a release's ⋮ menu
  The demo project's roadmap (scripts/screenshot.js demoRoadmap): stage 1 "Stability first" is done
  (its run is months old); stage 2 "Tonight" has a running run (#16 "Keyboard focus is lost after
  closing a dialog", in code review for 52 minutes), a run waiting at a gate (#15), a failed run
  (#13 "Run reports"), a start refused before any run (#14 "Workspace safety and recovery") and two
  items done a few hours ago (#9, #12); stages 3 to 5 are planned. Its 10 items all run the
  software-development-local-hero workflow except stage 4 (test-batch) and stage 5
  (software-development).

  # ---- #291: the shipped releases on the Roadmap ------------------------------------------------------
  # The demo workspace has no release history: the scenarios add shipped releases holding the runs of a
  # stage's done items (stage 1 "Stability first": #11, months old; stage 2 "Tonight": #9 and #12, a few
  # hours ago). Assumption: the Releases filter shows a release's stages whatever the date filter; the
  # scenario still sets "Total" first, since stage 1's run is months old.

  @issue-291
  Scenario: A shipped release shows as a "Release" block closed by a dashed line with its version
    Given the app is open
    And the project shipped the release "v0.9.1" with the done runs of stage 2
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap shows the block "Release v0.9.1" right after stage 2
    And the release block "v0.9.1" shows its release card
    And a dashed version line reads "v0.9.1"

  @issue-291
  Scenario: Choosing a release in the Releases filter shows only its stages, counted in the head
    Given the app is open
    And the project shipped the release "v0.9" with the done runs of stage 1
    And the project shipped the release "v0.9.1" with the done runs of stage 2
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I set the roadmap's date filter to "Total"
    And I choose the release "v0.9" in the Releases filter
    Then the roadmap shows only stage 1
    And the roadmap header counts 1 stage for the release "v0.9"

  # ---- #421: the roadmap bar's summary of what is left ----------------------------------------------
  # The demo roadmap has items left in stages 2 to 5, tonight's runs already spent money, the test-batch
  # item (stage 4) has no estimate, and one cut line, "v0.10", closes stage 4 "Test batch": stage 5 is
  # after the last cut line.

  @issue-421
  Scenario: The roadmap bar sums up the planned cost and time of what is left, and what was spent
    Given the app is open with costs shown in dollars
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap bar shows the planned cost and time of what is left, with its items and stages
    And the roadmap summary counts the items without an estimate
    And the roadmap summary shows what was spent next to it
    And the roadmap summary's tooltip says "work time; gates not included"

  @issue-421
  Scenario: "By release" lists the planned work of each cut line, then what comes after the last one
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the roadmap summary by release
    Then the release list has 2 rows
    And release row 1 names "v0.10" with its planned cost and time
    And release row 2 names "after the last cut line" with its planned cost and time

  @issue-421
  Scenario: Without cut lines the roadmap summary offers no "By release" toggle
    Given the app is open with costs shown in dollars
    And the roadmap has no cut lines
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap bar shows the planned cost and time of what is left, with its items and stages
    And the roadmap summary offers no "By release" toggle

  # ---- #425: Planned shows the latest release, All every release -----------------------------------
  # The demo workspace has no release history: the scenarios ship "v0.9" with stage 1's runs and
  # "v0.9.1" with stage 2's (as #291), so "v0.9.1" is the release furthest down the roadmap. The date
  # filter is set to "Total" since stage 1's run is months old.

  # #221: "In Planned the Roadmap shows only the most recent release" and "In All the Roadmap shows every
  # release" are one walk: Planned first, then All.
  @issue-425
  Scenario: In Planned the Roadmap shows only the most recent release, and All shows every release
    Given the app is open
    And the project shipped the release "v0.9" with the done runs of stage 1
    And the project shipped the release "v0.9.1" with the done runs of stage 2
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I set the roadmap's date filter to "Total"
    Then the roadmap's item switch is on "Planned"
    And the roadmap shows the release block "v0.9.1"
    And the roadmap does not show the release block "v0.9"
    When I switch the roadmap to "All"
    Then the roadmap shows the release block "v0.9"
    And the roadmap shows the release block "v0.9.1"

  @issue-425
  Scenario: A release chosen in the Releases filter shows on its own, also in Planned
    Given the app is open
    And the project shipped the release "v0.9" with the done runs of stage 1
    And the project shipped the release "v0.9.1" with the done runs of stage 2
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I set the roadmap's date filter to "Total"
    And I choose the release "v0.9" in the Releases filter
    Then the roadmap's item switch is on "Planned"
    And the roadmap shows the release block "v0.9"
    And the roadmap does not show the release block "v0.9.1"

  # ---- #555: a planned release is an item of the Roadmap ----------------------------------------------
  # The demo roadmap plans one release, "v0.10", on a cut line after stage 4 "Test batch"; stage 5
  # waits for it. While planned, its card shows right after its dashed line: its name, the stages it
  # closes and its estimate.

  @issue-555
  Scenario: A planned release shows its card right after its dashed line, with the stages it closes and its estimate
    Given the app is open with costs shown in dollars
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap shows the block "Release v0.10" right after stage 4
    And the release block "v0.10" shows its release card
    And the card of the planned release "v0.10" comes right after its dashed line
    And the card of the planned release "v0.10" names the stages it closes, up to stage 4
    And the card of the planned release "v0.10" shows its estimate

  @issue-555
  Scenario: Disabling the stage before a planned release leaves the release in place
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the stage actions menu of stage 4
    And I choose "Disable" in the stage actions menu
    Then stage 4 is shown as disabled
    And the roadmap shows the release block "v0.10"
    And the card of the planned release "v0.10" comes right after its dashed line
    When I reload the app
    And I open "Backlog" in the sidebar
    And I open the Roadmap
    Then stage 4 is shown as disabled
    And the card of the planned release "v0.10" comes right after its dashed line

  @issue-555
  Scenario: Removing a planned release can be undone from its toast
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I remove the planned release "v0.10"
    Then a toast says "Removed the release v0.10" with an "Undo" button
    And the roadmap does not show the release block "v0.10"
    When I click "Undo" in the toast
    Then the roadmap shows the release block "v0.10"
    And the card of the planned release "v0.10" comes right after its dashed line

  # ---- #210: a release block's ⋮ menu: Remove from the roadmap, Stop, Open run ---------------------------
  # The demo roadmap's cut line "v0.10" (after stage 4) is renamed "1.0.0" and given a release run
  # (release.yaml, run id ending in "rel00210"): failed (its E2E suite red), or still running (in its E2E
  # suite, alive in another app). Once its release run started, the cut line is a release block; every
  # release block has a ⋮ menu like a stage's (#748). Remove asks first, then the block and its cut line go
  # (the stages after it no longer wait); Undo brings it back; the release run stays in the history.
  # A running release offers Stop and Open run, never Remove.
  # Assumption: the toast after the removal says "Removed the release 1.0.0" (as a planned release's, #555).

  @issue-210
  Scenario: A failed release is removed from the roadmap from its ⋮ menu, after a confirm, and Undo brings it back
    Given the app is open
    And the roadmap's cut line "v0.10" became the release "1.0.0", whose release run failed
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap shows the release block "1.0.0"
    When I open the ⋮ menu of the release block "1.0.0"
    Then the release actions menu offers "Open run"
    And the release actions menu offers "Remove from the roadmap"
    And the release actions menu does not offer "Stop"
    When I choose "Remove from the roadmap" in the release actions menu
    Then the confirm dialog asks "Remove Release 1.0.0 from the roadmap? Its run stays in the history"
    When I press "Remove" in the confirm dialog
    Then the roadmap does not show the release block "1.0.0"
    And the roadmap does not show the cut line "1.0.0"
    And a toast says "Removed the release 1.0.0" with an "Undo" button
    When I click "Undo" in the toast
    Then the roadmap shows the release block "1.0.0"

  @issue-210
  Scenario: The run of a release removed from the roadmap stays listed in Runs
    Given the app is open
    And the roadmap's cut line "v0.10" became the release "1.0.0", whose release run failed
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the ⋮ menu of the release block "1.0.0"
    And I choose "Remove from the roadmap" in the release actions menu
    And I press "Remove" in the confirm dialog
    Then the roadmap does not show the release block "1.0.0"
    When I open "Runs" in the sidebar
    Then the run list shows the run "rel00210"

  @issue-210
  Scenario: A running release's ⋮ menu offers Stop and Open run, never Remove
    Given the app is open
    And the roadmap's cut line "v0.10" became the release "1.0.0", whose release run is still running
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I open the ⋮ menu of the release block "1.0.0"
    Then the release actions menu offers "Stop"
    And the release actions menu offers "Open run"
    And the release actions menu does not offer "Remove from the roadmap"

  # ---- #253: a release block from a release run that did not ship, with no release entry ------------------
  # A release run "1.0.0" (run id ending in "rel00210") failed, started without any cut line or release entry
  # naming it: the Roadmap places its block by the next release's runs (tonight's done items, stage 2). Its ⋮
  # menu offers Remove too, with the same confirm as an entry's; the block goes (the run stays in the
  # history) and Undo brings it back. Assumption: the toast says "Removed the release 1.0.0" (as #210's).

  @issue-253
  Scenario: A failed release with no cut line is removed from the roadmap from its ⋮ menu, and Undo brings it back
    Given the app is open
    And the release run of "1.0.0" failed, with no release entry in the roadmap
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap shows the release block "1.0.0"
    And the roadmap does not show the cut line "1.0.0"
    When I open the ⋮ menu of the release block "1.0.0"
    Then the release actions menu offers "Remove from the roadmap"
    When I choose "Remove from the roadmap" in the release actions menu
    Then the confirm dialog asks "Remove Release 1.0.0 from the roadmap? Its run stays in the history"
    When I press "Remove" in the confirm dialog
    Then the roadmap does not show the release block "1.0.0"
    And a toast says "Removed the release 1.0.0" with an "Undo" button
    When I click "Undo" in the toast
    Then the roadmap shows the release block "1.0.0"
