# Human text and the slop check (#432)

How a step's text for a person (an issue body, a retrospective) passes a deterministic AI-slop check, and the hits go back to the writer once before the text is saved.

- **The rules**: `skills/human-writing/SKILL.md`, loaded through `uses:` by every skill that writes for a person
  (pr-description, issue-writing, code-review, adr/rfc/design-doc/spec/plan/intent-writing, run-retrospective,
  backlog-product-owner); commit-message, issue-triage and clarity-score only cite it (the develop prompt's bound,
  #123). #385's document rules live there, not in `write-doc.yaml`.
- **The check**: `checkSlop(text)` in `packages/engine/domains/writing/slop-check.js` returns `{ ok, score, hits }`:
  the English and pt-BR banned phrases (`BANNED`, shared with the gate shape check of #438), emoji, "delve",
  "robust", "seamless", three stacked adjectives, a paragraph over 5 lines, a closing summary that repeats the body.
  Code spans and fenced blocks are ignored; score = 100 − 15 per hit.
- **The step key** `human_text: [field, "list[].field"]` (an agent step; `text` for a step without a schema):
  after a valid output, `workflow.js` runs `humanTextHits` on those fields; with hits it sends `rewritePrompt` to
  the same agent once (`slop_found` log), validates the rewrite again (not a schema retry), and only logs what is
  left (`slop_left`), never a second retry. Used by `issue.yaml` (write) and `retrospective.yaml` (analyze).
- **Reviewers**: clarity-score's "Slop check" section and code-review §6 score the readability of a run's PR body
  and docs, with notes pinned to the passage. A PR body the agent posts itself with `gh` is not an output field:
  the skill governs it, the check does not see it.
