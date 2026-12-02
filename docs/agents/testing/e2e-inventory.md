# The E2E inventory script

What `npm run e2e:inventory` parses, prints and writes (#216); its baseline numbers are in the E2E suites topic (`e2e-suites.md`).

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

## The baseline against the study

**The distribution per suite of the baseline differs from the study's table** beyond the 28
scenarios added since: shell-and-home 30 against 53, setup-and-clis 15 against 24, runs-list 14
against 20, city-and-quality 75 against 56, run 78 against 70, workflows 32 against 25. The study
did not keep its file → suite map, so this one was rebuilt by screen (cross-cutting files as in
[e2e-suites.md](e2e-suites.md)): the owner checks it before the later steps move files.
