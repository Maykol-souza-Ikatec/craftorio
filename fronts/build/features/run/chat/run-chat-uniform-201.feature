@screen-run-chat
Feature: Every message of the run chat in one mould, each with its author
  The run chat draws each message the same way (#201, the owner's design of 2026-11-29): an avatar column and a
  bubble of the same width, the header naming who says it. The orchestrator's messages carry the orchestrator's
  console, a gate is a question for you (the amber person) and your answer is yours (the blue person), on the
  left like every other message.

  # Before #201: the orchestrator's lines were a dashed strip indented 58px, its step messages a centred 720px card,
  # the gate the full width with no avatar and the answer a right-aligned bubble at 60%. The run is simulated (a
  # Security run of next that only the major 15.5.28 fixes, its major tests recorded failing) and waits at its
  # major upgrade gate.
  @issue-201
  Scenario: A Security run's chat shows the gate, the orchestrator's messages and my answer in the same mould
    Given the app is open
    And a simulated Security run of the package "next" that only a major upgrade to "15.5.28" fixes is open
    When I open the run's chat
    Then the run chat asks me a question at the major upgrade gate, waiting for my answer
    And every message of the run chat has its author, its avatar and the same width
    And the orchestrator's messages in the run chat show the orchestrator's console
    When I answer the run chat's question with "take_major"
    Then the run chat's question says it was answered
    And my answer follows in the run chat as mine, on the left, as wide as the question
