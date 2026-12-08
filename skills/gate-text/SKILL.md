---
name: gate-text
description: Writes the short text a human gate shows from an agent's output (a summary, a failure report, a review summary, a build report, evidence) in the gate's fixed shape - one fact line first, numbers over adjectives, no recap. Use in every step whose output a workflow interpolates into a human gate.
summary: "Agent text that lands in a gate: one fact line, a number, no recap, no hedging (#438)"
used_by: "developer, test writer, reviewer, verifier, build, merge resolver"
# kept short: it is inline in the develop prompt, under its 36K margin (#123)
---

# Gate text

A gate shows your `summary`, `failure_report`, `report`, `findings`, `cause` or `evidence` (#438):
- First line: what happened and its number, at most 25 words ("3 of 41 tests fail in `a.test.js`").
- One fact per line; logs, paths and commits on their own lines; numbers, never "several".
- No recap, hedging, emoji or recommendation (the gate has its own); the Language line's language.
