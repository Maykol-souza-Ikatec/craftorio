@screen-product-owner
Feature: The Product Owner reorganizes the planned part of the roadmap
  Issues filed one by one each land in a stage of their own. Asked to "Reorganize the roadmap" (a
  suggestion of the Product Owner's drawer) or a free question such as "Group these issues", the Product
  Owner rearranges the planned items: it merges them, moves them between stages, empties stages. What has
  started (running, waiting, done, failed, parked) and its stage's place never change. Its answer shows the
  roadmap before and after; Apply rewrites the roadmap in one save, undone from its toast or from "Restore
  an earlier version".

  # What these scenarios stand on (#160):
  # - The demo project's roadmap (scripts/screenshot.js demoRoadmap) keeps what has started: stage 1
  #   "Stability first" (done) and stage 2 "Tonight" (#16 "Keyboard focus is lost after closing a dialog"
  #   running, #15 waiting at a gate, #13 failed, two done items). The step seeding it removes every item
  #   that never ran (the demo's planned stages and the refused #14) and adds the scenario's own.
  # - The three planned issues are made up (#3961 to #3963, small): the first two on the workflow "Feature",
  #   the third on "Fix", each in a stage of its own (stages 3, 4 and 5).
  # - Assumed simulated answer (no model call, as the simulated plan): the planned items are merged into one
  #   item in the first planned stage while their issues stay under the strategy's cap; the emptied stages
  #   go. The merged item keeps the workflow most of its issues ran on ("Feature", two of three) and the
  #   proposal says so. With nothing planned, the answer says there is nothing to reorganize.
  # - The toast's texts: "Roadmap reorganized" with "Undo" after Apply, as #281's removal toast.

  # not merged with the next scenario (#220): two reorganizations in one conversation make "apply the
  # reorganization" ambiguous and change the version history.
  @issue-160
  Scenario: Three planned issues in three stages are merged into one item, shown before and after, and the roadmap goes back with Undo
    Given the app is open
    And the roadmap's planned stages are three stages of one issue each: "Empty runs list has no hint", "Stop button keeps its old colour" and "Cost meter has no tooltip"
    When I open "Backlog" in the sidebar
    And I open the Product Owner
    And I ask the Product Owner to reorganize the roadmap
    Then the Product Owner answers
    And the reorganization shows the roadmap before, with "Empty runs list has no hint", "Stop button keeps its old colour" and "Cost meter has no tooltip" in three stages
    And the reorganization shows the roadmap after, with "Empty runs list has no hint", "Stop button keeps its old colour" and "Cost meter has no tooltip" merged into one item and two stages going
    And the reorganization says the merged item keeps the workflow "Feature", and why
    When I apply the reorganization
    Then a toast says "Roadmap reorganized" with an "Undo" button
    When I click "Undo" in the toast
    Then the toast says "Restored"
    When I close the Product Owner
    And I open the Roadmap
    Then the roadmap plans "Empty runs list has no hint", "Stop button keeps its old colour" and "Cost meter has no tooltip" in three stages of their own

  @issue-160
  Scenario: Asked to group the issues, the Product Owner leaves the running item in its stage, and an earlier version brings the stages back
    Given the app is open
    And the roadmap's planned stages are three stages of one issue each: "Empty runs list has no hint", "Stop button keeps its old colour" and "Cost meter has no tooltip"
    When I open "Backlog" in the sidebar
    And I open the Product Owner
    And I ask the Product Owner "Group these issues"
    Then the Product Owner answers
    And the reorganization shows the running item "Keyboard focus is lost after closing a dialog" unchanged in the stage "Tonight"
    When I apply the reorganization
    And I close the Product Owner
    And I open the Roadmap
    Then stage 2 is the stage "Tonight"
    And the running item "Keyboard focus is lost after closing a dialog" is in stage 2 of the roadmap
    And stage 3 is the last stage of the roadmap, with one item holding "Empty runs list has no hint", "Stop button keeps its old colour" and "Cost meter has no tooltip"
    When I open the roadmap's ⋮ menu
    And I choose "Restore an earlier version…" in the roadmap's menu
    And I restore the most recent earlier version
    Then the roadmap plans "Empty runs list has no hint", "Stop button keeps its old colour" and "Cost meter has no tooltip" in three stages of their own

  @issue-160
  Scenario: With nothing planned, the Product Owner says there is nothing to reorganize and offers no Apply
    Given the app is open
    And the roadmap has nothing planned
    When I open "Backlog" in the sidebar
    And I open the Product Owner
    And I ask the Product Owner to reorganize the roadmap
    Then the Product Owner answers
    And the Product Owner says there is nothing planned to reorganize
    And the Product Owner's answer offers no way to apply a reorganization
