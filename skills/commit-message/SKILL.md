---
name: commit-message
description: "How a run writes its commit messages (#279) - Conventional Commits, `type(scope)!: subject (#n)`, the type from the issue's type:* label or the workflow, the scope from area:*, footers, and the project's own convention first. Use for every agent that commits."
summary: "Commit messages as `type(scope)!: subject (#n)`; the project's own convention wins"
used_by: "developer, test_writer, healer, security fixers"
# #279: the body is inline in every committing agent's prompt (the develop prompt's 36K bound): the
# essentials only; the type table, examples and the check's details are in reference.md, read on demand
---

# Commit messages

`type(scope)!: subject (#n)`, a body (why), footers: `BREAKING CHANGE: …`, `Closes #n`, `Co-Authored-By`.
- Your prompt's prefix, else type from `type:*` or the workflow (`feat`, `fix`, `refactor`, `docs`, `test`,
  `chore`), scope from `area:*`. `!` when it breaks. Subject imperative, lowercase, no period.
- Never a secret or a local path. The body follows `human-writing` (#432): the why first, no filler.
- A project's own convention (commitlint, `CONTRIBUTING.md`) needs `commit_convention: free` in
  `.craftorio/project.yaml`.
