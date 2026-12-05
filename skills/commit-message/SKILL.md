---
name: commit-message
description: "How a run writes its commit messages (#279) - Conventional Commits, `type(scope)!: subject (#n)`, the type from the issue's type:* label or the workflow, the scope from area:*, footers, and the project's own convention first. Use for every agent that commits."
summary: "Commit messages as `type(scope)!: subject (#n)`; the project's own convention wins"
used_by: "developer, test_writer, healer"
---

# Commit messages

Changelogs and version bumps are read from history: every commit says its intent. Format:

```
type(scope)!: subject (#n)

Body: why the change, not what the diff shows.

BREAKING CHANGE: what breaks and how to move on
Closes #n
Co-Authored-By: <the co-author line the project uses>
```

- **type**: from the issue's `type:*` label (`type:feature` → `feat`, `type:bug`/`type:fix` → `fix`,
  `type:refactor` → `refactor`, `type:docs` → `docs`), else the workflow's (feature → `feat`, fix → `fix`,
  refactor → `refactor`). Tests alone: `test`; tooling, merges, releases: `chore`. Also `perf`, `build`,
  `ci`, `style`, `revert`. Lowercase.
- **scope**: the issue's `area:*` label value (`area:releases` → `(releases)`); none: no parentheses.
- **`!`** and a `BREAKING CHANGE:` footer for a breaking change.
- **subject**: imperative, lowercase start, no final period, under ~72 characters, the issues as `(#n)`
  (several: `(#3, #4)`).
- **footers**: last paragraph, one per line: `BREAKING CHANGE:`, `Closes #n` / `Refs #n`, the co-author.
- **Never** a secret, a token, a local path (`C:\Users\…`, `/home/…`) or a machine name in a message.

## The project's own convention wins

A commitlint config, a `CONTRIBUTING.md` rule or `.craftorio/project.yaml` `commit_convention: free` comes
first: follow it (with `free`, keep the project's habit and its `(#n)`). The `commit_check` step checks the
run's commits; a finding names the subject to reword (`git commit --amend`, `git rebase`).
