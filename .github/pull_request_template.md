## Issue

<!-- The issue this PR closes (Closes #123). Every PR starts from an issue written with the issue skills (docs/agents/issues.md): context, Expected files, Tasks. -->

## What changed

<!-- What this PR does and why, in English. Which of the issue's Tasks it covers. -->

## How it was tested

<!-- The commands you ran and their result. CI runs these again on the PR. -->

- [ ] `npm run check`
- [ ] `npm run typecheck`
- [ ] the unit tests of the code you changed (`node --test <files>`)
- [ ] the E2E scenarios of the screens you changed (`npm run test:e2e -- --grep @issue-<n>` or the screen's tag)
- [ ] new behaviour has a test (unit or E2E); no test was weakened or skipped to pass

## Screenshots

<!-- For UI changes: before and after (npm run screenshot -- --view <screen> --out <dir>). Compare with the issue's design frames when it has them. -->

## Checklist

- [ ] English in code, commits, the PR and issues (the interface follows its i18n catalogs)
- [ ] Conventional commit messages referencing the issue (`fix(docs): … (#123)`)
- [ ] No secrets, tokens or personal data in the diff or the screenshots
- [ ] Docs updated when behaviour or a screen changed (docs/, docs/screens/)
