---
name: gate-text
description: Writes the short text a human gate shows from an agent's output (a summary, a failure report, a review summary, a build report, evidence) in the gate's fixed shape - one fact line first, numbers over adjectives, no recap. Use in every step whose output a workflow interpolates into a human gate.
summary: "Agent text that lands in a gate: one fact line, a number, no recap, no hedging (#438)"
used_by: "developer, test writer, reviewer, verifier, build, merge resolver"
---

# Gate text

The owner decides a gate from its first two lines (#438): what happened, then the recommendation.
Your `summary`, `failure_report`, `report`, `findings`, `cause` or `evidence` may be that first line
or its Details. Write them so the first line alone says what happened.

## Rules

- **First line: the fact and the number that matters**, at most 25 words: "3 of 41 tests fail in
  `checkout.test.js`", not "There are some issues with the tests".
- **Numbers over adjectives**: counts, files, rounds, durations; never "several", "many", "significant".
- **One fact per line** after the first; at most 3 lines per paragraph. Evidence (logs, paths,
  commits) goes in its own lines, never inside the first one.
- **No recap, no filler, no hedging**: no "In summary", "As mentioned", "It seems", "I think",
  "Great news", no emoji, no ✖/✔ symbols.
- **Never a recommendation or an option** in your text: the gate has its own recommendation line and
  buttons; a second one confuses the choice.
- **One language**: the Language line's language for the whole text; code, paths and ids stay as
  they are.
