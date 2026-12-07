# Filing an issue

Every issue opened on `eduardogalbiati/craftorio` follows these steps, whoever opens it: the app's
agents (the `issue` workflow, the Product Owner) or a Claude Code or Codex session in the repository.

1. **English**, like the rest of the repository.
2. **Search first**, open and closed issues and open PRs: add to an issue that covers the problem
   instead of opening a duplicate.
3. **Write it** with [issue-writing](../../skills/issue-writing/SKILL.md): a context with evidence
   (file:line, run id, numbers), the decisions already taken, `## Expected files`, and `## Tasks`
   whose items someone else can check.
4. **Rate it** with [issue-triage](../../skills/issue-triage/SKILL.md): `impact:<1-5>` and
   `complexity:<1-5>`, each with a one-line reason, plus the kind (`bug`, `enhancement` or
   `documentation`) and the areas (`area:engine`, `area:renderer`, `area:workflows`, `area:docs`).
   Existing labels only.
5. **File it** with [issue-creator-gh](../../skills/issue-creator-gh/SKILL.md), with those labels.

## Why the labels matter

`complexity:n` sizes the run that picks the issue up:

- The context allowance scales with the sum of the run's issues' complexity, and an issue without
  the label counts as 3 ([agents-and-steps.md](engine/agents-and-steps.md)).
- Feature's light path needs complexity 1 or 2, so an issue without the label always takes the full
  path ([light-path.md](engine/light-path.md)).

## An account without write access

GitHub drops, without an error, the labels of an author who cannot write to the repository. A
session on such an account still rates the issue and ends the body with a
`Suggested labels: bug, impact:4, complexity:2, area:engine` line, keeping each score's one-line
reason. The owner applies the labels. The issue is an outside one either way (#90): it needs the
owner's Approve before it reaches the roadmap.
