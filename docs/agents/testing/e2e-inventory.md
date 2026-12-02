# The E2E inventory script

What `npm run e2e:inventory` parses, prints and writes (#216) and its first baseline; the numbers
measured after the merges (#223) are in the E2E suites topic (`e2e-suites.md`).

## The inventory: `npm run e2e:inventory`

`scripts/e2e-inventory.js` parses the feature files (`features/`, each front's `features/`, the
folders of `source-tree.featureDirs`) with `@cucumber/gherkin` and the step definitions
(`<dir>/steps/**/*.js`) with `@cucumber/cucumber-expressions`. It starts no app: the step files are
required with their `fixtures` module stubbed, so steps defined in a loop are found too.

```
npm run e2e:inventory -- [--root <dir>] [--results <file>] [--out <file>]
```

It prints, then writes the whole inventory as JSON to `--out` (default
`.test-output/e2e/inventory.json`, gitignored):

- **Totals**: scenarios (a Scenario Outline counts once), feature files, step definitions, the
  definitions used by one scenario only and those used by none (`unusedDefinitions`).
- **Per scenario**: feature file, suite, effective tags (the feature's and the scenario's), issues
  (`@issue-N`), number of steps, and the definition each step resolves to (`file`, `pattern`;
  `null` when none, printed as "steps resolve to no definition").
- **Per suite**: scenarios, files, shared paths and, with the times, minutes and launch share.
- **Shared paths**: per suite, the groups of scenarios sharing their launch step (the first
  `the app is open…`) and the three steps after it, with the count per group: the merge
  candidates of the later steps.
- **Times**: from a Playwright `results.json` (default `.test-output/e2e/results.json`, written by
  `npm run test:e2e`), each scenario's duration and the share spent in the launch steps
  (`the app is open…`), per suite and in total. Without the file it prints "times missing".
- **Unassigned**: feature files in no suite folder (or in two); the script lists them and exits 1.
- **Load errors**: step files that do not load with the stubbed fixtures; listed, exit 1 (their
  definitions would be missing from the counts).
- **Unmatched sources**: suite globs that match no source file; a warning.
- Shared paths group by the step texts: the keyword (`When`, `And`) is ignored, as playwright-bdd does.

## Baseline (first run, 2026-12-02, local main `28558d4b`)

| | count |
|---|---|
| Scenarios | 845 |
| Feature files | 141 |
| Step definitions | 2,520 |
| Used by one scenario | 1,557 |
| Used by none | 21 (0 after #217 removed them) |
| Shared-path groups | 108 (319 scenarios) |
| Whole-suite time | 21.2 min for 614 scenarios (2026-11-26, 4 workers, WSL) |

Scenarios per suite at the baseline: agents-and-oracle 32, night-watch 15, city-and-quality 75,
reports-and-analyses 16, security 23, artifacts 10, backlog 37, product-owner 25, project-wizard
119, projects 8, releases 22, roadmap 111, run 78, run-pull-requests 13, runs-list 14, workflows 32,
discovery 18, documents 16, inbox 6, mockups 23, language 42, settings 65, setup-and-clis 15,
shell-and-home 30. The study of 2026-12-01 counted 817 scenarios and 2,434 definitions with a
throwaway parser on an older main; the numbers above are the ones the later steps compare against.

## The baseline against the study

**The distribution per suite of the baseline differs from the study's table** beyond the 28
scenarios added since: shell-and-home 30 against 53, setup-and-clis 15 against 24, runs-list 14
against 20, city-and-quality 75 against 56, run 78 against 70, workflows 32 against 25. The study
did not keep its file → suite map, so this one was rebuilt by screen (cross-cutting files as in
[e2e-suites.md](e2e-suites.md)): the owner checks it before the later steps move files.
