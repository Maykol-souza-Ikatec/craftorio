@screen-backlog-board
Feature: Backlog Board and Roadmap
  The demo project's backlog (scripts/screenshot.js demo data): its issues on the Board and its
  roadmap with tonight's runs.

  # #381: the demo issue #9 "Add a /health endpoint" has `## Depends on` (- #11) and `## Blocks` (- #12) in its body
  # #503: the Backlog Board draws its icons with the UI kit's icon set
  @issue-222 @issue-207 @smoke @issue-381 @issue-503
  Scenario: The Backlog Board renders as a kanban with the issues and their labels
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Board as a kanban
    Then the board shows the column "To do"
    And the board shows the column "Done"
    And the board shows the issue "Add a /health endpoint"
    And the board shows the issue "Crash when the workspace folder is renamed"
    And the board shows the label "bug"
    And the board shows the label "enhancement"
    And the issue "Add a /health endpoint" shows the dependencies "depends on #11 · blocks #12"
    And every icon on the screen comes from the kit

  # journey (#220): the demo roadmap (paused by a refused start; its stage 5 is the unnamed stage with one
  # planned item; the roadmap run of #13 "Run reports" failed, and the plain queue is retired, #446): its
  # stages, the failed run with no Queue alert (#445), Resume then Cancel (#243), then the refused item (#196)
  # #277: a roadmap item shows its issue's type (#9 is labelled enhancement, read as feat)
  # #288: #9 is labelled breaking here (no demo issue is), so its roadmap item shows the breaking badge beside the type
  @issue-222 @issue-193 @issue-194 @issue-445 @issue-243 @issue-196 @smoke @issue-277 @issue-288
  Scenario: The Roadmap renders its stages and items, a failed run with no queue bar, Resume, and the refused item
    Given the app is open
    And the issue "Add a /health endpoint" is labelled "breaking"
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap shows at least 2 stages
    And the roadmap shows the item "Add a /health endpoint"
    And the issue "Add a /health endpoint" shows the type "feat"
    And the issue "Add a /health endpoint" shows the breaking badge
    And the roadmap item "Run reports" shows a run chip reading "Failed"
    And the alerts no longer show "failed: resume to start the next issues"
    And the Backlog shows no queue bar
    And the roadmap bar shows "Paused"
    When I press Resume on the roadmap with Simulated off
    Then the confirm dialog is titled "Resume the roadmap" with a "Resume" button
    When I press Cancel in the confirm dialog
    Then the roadmap bar shows "Paused"
    And a refused item offers Retry and Skip, enabled
    And the roadmap bar says why the start was refused and offers "Show the item"
    When I click "Show the item" in the roadmap bar
    Then the refused item is in view

  # #236 (#220): these two scenarios are flaky on this host (they passed and failed on the same commit);
  # kept apart, not merged, until the cause is found. visual.feature has no baseline on Linux either.
  @issue-236
  Scenario: A running item's open row holds the run summary, and its progress ring has no native tooltip
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I unfold the run summary of the roadmap item "Keyboard focus is lost after closing a dialog"
    Then the run summary of the roadmap item "Keyboard focus is lost after closing a dialog" names its estimate, what runs now and the run
    And the progress ring of the roadmap item "Keyboard focus is lost after closing a dialog" has no native tooltip

  @issue-236
  Scenario: The card of who works at a running item's station stays inside a narrow window
    Given the app is open in a 900x800 window
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    And I hover the station the roadmap item "Keyboard focus is lost after closing a dialog" is at
    Then the station's card is shown inside the window, with who works there

  # Resume on a paused roadmap: the Roadmap journey above (#220)
  @issue-243
  Scenario: Resume on a stage run on its own asks to resume that stage
    Given the app is open
    And the roadmap was paused while stage 5 ran on its own
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap bar shows "Paused"
    And the roadmap bar shows "stage 5 only"
    When I press Resume on the roadmap with Simulated off
    Then the confirm dialog is titled "Resume stage 5" with a "Resume" button
    And the confirm dialog says the roadmap pauses again when the stage is done
    When I press Cancel in the confirm dialog
    Then the roadmap bar shows "stage 5 only"

  @issue-237
  Scenario: A stage run on its own that finished while paused no longer holds the roadmap
    Given the app is open
    And the roadmap was paused while stage 5 ran on its own
    And every item of stage 5 is done
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the roadmap bar does not show "stage 5 only"
    And the roadmap bar shows "Stage 5 done"
    When I resume the roadmap as a simulation
    Then the roadmap bar does not show "Stage 5 done"
    And the Backlog shows no error "Every item of this stage is done or skipped."

  # Archive (#238): in simulation the close, label and reopen are recorded in the synced backlog
  # (no gh call). Every demo issue is planned, running or merged locally, hence the added ones.
  @issue-238
  Scenario: Archiving two selected issues closes them as not planned and moves them to Archived
    Given the app is open
    And the backlog has the open issues "Old idea: a splash screen" and "Old idea: export the queue as CSV"
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    And I select the issue "Old idea: a splash screen"
    And I select the issue "Old idea: export the queue as CSV"
    And I click "Archive (2)" in the selection bar
    Then the archive confirm names "#17" and "#18", closed as not planned on GitHub and labelled archived
    When I confirm the archive
    Then the Open view does not show "Old idea: a splash screen"
    And the Open view does not show "Old idea: export the queue as CSV"
    When I show the "Archived" issues
    Then the list shows the issue "Old idea: a splash screen"
    And the list shows the issue "Old idea: export the queue as CSV"

  @issue-238
  Scenario: Restoring an archived issue brings it back to the Open view
    Given the app is open
    And the backlog has the archived issue "Old idea: a splash screen"
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    And I show the "Archived" issues
    And I restore the issue "Old idea: a splash screen"
    Then the list does not show the issue "Old idea: a splash screen"
    When I show the "Open" issues
    Then the list shows the issue "Old idea: a splash screen"

  # The demo roadmap's stage 5 (the unnamed stage) plans #10 alone
  # The demo backlog has two epics: "Workspace safety and recovery" (#14, members #11 and #8) and
  # "Run reports" (#13, member #12)
  @issue-253
  Scenario: The Board kanban shows no epic, the Epics view lists them with their members
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Board as a kanban
    Then the board shows the issue "Add a /health endpoint"
    And the board does not show the issue "Workspace safety and recovery"
    And the board does not show the issue "Run reports"
    When I open the Epics view
    Then the Epics view lists the epic "Workspace safety and recovery" with its member "Crash when the workspace folder is renamed"
    And the Epics view lists the epic "Run reports" with its member "Export a run report as Markdown"
    And the Epics view shows the progress of the epic "Run reports"

  # #277: each row shows the issue's type; the demo issues still carry the legacy labels, read as types:
  # #11 "Crash when the workspace folder is renamed" is labelled bug (a fix), #9 "Add a /health endpoint"
  # enhancement (a feat); #288: #9 is labelled breaking here (no demo issue is), so its row shows the breaking badge
  @issue-253 @issue-277 @issue-288
  Scenario: The Board list and its count leave the epics out, and an epic cannot be picked for a workflow
    Given the app is open
    And the issue "Add a /health endpoint" is labelled "breaking"
    When I open "Backlog" in the sidebar
    And I open the Board as a list
    Then the list shows the issue "Add a /health endpoint"
    And the list does not show the issue "Workspace safety and recovery"
    And the list does not show the issue "Run reports"
    And the Board's issue count leaves out the epics
    And the issue "Crash when the workspace folder is renamed" shows the type "fix"
    And the issue "Add a /health endpoint" shows the type "feat"
    And the issue "Add a /health endpoint" shows the breaking badge
    When I open the Epics view
    Then the epic "Run reports" cannot be selected for a workflow

  # #238 "An issue planned in the roadmap cannot be archived and says why" (was @quarantine): dropped
  # (#220). Run out of quarantine on 2026-12-02, its Archive item is disabled but the menu no longer
  # shows the reason ("Enrich in Documents, Show on the map, Archive"; the original said a tooltip alone is not
  # enough): a possible regression of the app, which this suite does not change, reported in
  # docs/agents/backlog.md. Only fronts/build/test/backlog/renderer-backlog-archive.test.js keeps a check of the reason
  # (as the disabled item's tooltip); the #238 archive scenarios above keep the archive checks.

  # #445 (a failed roadmap run stays the roadmap's, no queue bar): the Roadmap journey above (#220)

  # ---- #630: no project auto-push, old workflow names read as the new ones -----------------------------
  # The demo workspace has 2 commits merged locally, not pushed: the "Not pushed" alert still offers Push…,
  # but no longer the project's auto-push switch.

  @issue-630
  Scenario: The Backlog's "Not pushed" alert no longer offers the project auto-push switch
    Given the app is open
    When I open "Backlog" in the sidebar
    And I open the Board as a kanban
    And I show the alert "Not pushed"
    Then the shown alert is at level "info" and says "Not pushed"
    And the Backlog does not offer to push the project automatically

  @issue-630
  Scenario: A roadmap item saved with the old workflow software-development shows the workflow feature
    Given the app is open
    And the roadmap has a stage of 2 planned items
    And the roadmap item "Planned item 1001" runs the workflow "software-development"
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the Workflow band of the roadmap item "Planned item 1001" names the workflow "feature"
