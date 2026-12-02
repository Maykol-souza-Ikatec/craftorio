@screen-run-chat
Feature: The run chat stays still while a run is live
  While a run goes on, the run chat adds its new messages and updates the one that changes, without
  drawing again the messages already on the screen: nothing blinks, a section I expanded stays open,
  the avatars are not redrawn, and the chat still follows the latest message, with "Jump to latest"
  when I scroll up.

  # #206. The run is a simulated feature run (features/support/workflows.js) with Validation "Validated":
  # several agents' turns and orchestrator lines arrive, then it waits at a gate card. "The same one on
  # the screen" is checked from the page: features/steps/run-chat-live-206.steps.js marks the element
  # and finds the mark again after more messages arrived (an element drawn again loses it). The first two
  # scenarios open the app with turns of a few seconds, so the run is still live when the chat is marked.

  @issue-206
  Scenario: An expanded list of the orchestrator's events stays open while new messages arrive
    Given the app is open with simulated turns of a few seconds
    When I choose the workflow "feature" in the Start panel
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    And I switch the run to its chat
    And I expand the first list of the orchestrator's events in the run chat
    And more of the run's messages arrive, up to its gate card
    Then the list of the orchestrator's events I expanded is still open, the same one on the screen

  @issue-206
  Scenario: The messages already in the run chat and their avatars are not redrawn while the run goes on
    Given the app is open with simulated turns of a few seconds
    When I choose the workflow "feature" in the Start panel
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    And I switch the run to its chat
    And I note the messages in the run chat and their avatars
    And more of the run's messages arrive, up to its gate card
    Then every message I noted is still the same one on the screen, with the same avatar

  @issue-206
  Scenario: The run chat follows the latest message while the run is live, and Jump to latest brings it back
    Given the app is open
    When I choose the workflow "feature" in the Start panel
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    And I switch the run to its chat
    Then the run chat shows a gate card waiting for my approval
    And the run chat shows its latest message, the gate card, without a "Jump to latest" button
    When I scroll the run chat up to its first message
    Then the run chat offers a "Jump to latest" button
    When I click "Jump to latest" in the run chat
    Then the run chat shows its latest message, the gate card, without a "Jump to latest" button
