# The format check step (#282)

How the style workflow proves that the formatter's diff is formatting only, and stops a style run whose diff changes logic.

- A **format check step** (`type: format_check`, no agent, no model call; `runFormatCheckStep` in
  `run/format-check-step.js` → `packages/engine/engine/format-only.js` `formatOnly`): every file changed
  since the base (`changedFiles` of affected-tests.js: committed, uncommitted, untracked), read at the
  merge-base and on disk, must be formatting only: JavaScript/TypeScript compare their ASTs (the shared
  `parse` of `@craftorio/shared/code-complexity`, positions and raw literals ignored; an `after` that no
  longer parses fails), other files their text with whitespace and line endings normalised; an added or a
  removed file fails.
- Output `{ kind: 'format_check', status: pass | fail | skipped, files, reason, message, round, commit? }`:
  `pass` commits what the formatter left uncommitted (`style: format with the project formatter (#n)`)
  and lists every touched file; `fail` lists the files that are more than formatting and its reason calls
  it a refactor; `skipped` without a checkout or a base, or in a simulated run.
- workflows/style.yaml runs it as `format_proof` after the formatter (`type: check` on
  `inputs.format_command`); `fail` ends the run as failed, with no merge.
