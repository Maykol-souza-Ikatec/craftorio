// The E2E selection of a run (#218): the files a branch changed → the screen suites of
// e2e-suites.json whose `sources` globs (or `folder`, for a changed feature file) match one of them.
// scripts/e2e.js uses it for `--changed <base>` and `--screens <a,b>`; the grep it builds is
//   @issue-<n>(?![0-9])|…|@screen-<suite>(?![-a-z])|…|@smoke
// the smoke set always, each chosen suite's tag anchored (@screen-run never selects
// @screen-run-pull-requests), the run's own issues anchored (#93). A change that matches no suite
// (the engine, docs) runs the smoke set only; a project without e2e-suites.json keeps the old
// `@issue-<n>|@smoke` selection. Each chosen suite carries the files that matched it: the step's log
// says why (`suiteLines`).
//   selectE2e({ root, files, issues, screens }) → { grep, suites: [{ suite, files }] }
//   changedFiles(base, root)                     the files changed since base (affected-tests.js's)

'use strict';

const { changedFiles: changedSince } = require('@craftorio/engine/engine/affected-tests');
const { globToRegExp } = require('@craftorio/shared/globs');
const { readSuites } = require('./e2e-inventory');

const slash = (f) => String(f).replace(/\\/g, '/');

// a suite's matchers: its source globs, and its own feature folder
function matchers(s) {
  const globs = [...(s.sources || []), ...(s.folder ? [`${s.folder}/**`] : [])];
  return globs.map((g) => globToRegExp(g));
}

/** The grep of the issues and the suite names, the smoke set always (anchored tags). */
function grepOf(issues = [], suites = []) {
  return [
    ...issues.map((n) => `@issue-${n}(?![0-9])`),
    ...suites.map((s) => `@screen-${s}(?![-a-z])`),
    '@smoke',
  ].join('|');
}

/**
 * The changed files mapped to suites: each suite once, with the files that matched it, sorted by name.
 * `screens` names suites directly (`--screens`): kept when e2e-suites.json knows them, with no files.
 */
function selectE2e({ root, files = [], issues = [], screens = [] } = {}) {
  const known = readSuites(root);
  const chosen = new Map();
  const norm = files.map(slash);
  for (const s of known) {
    const res = matchers(s);
    const hit = norm.filter((f) => res.some((re) => re.test(f)));
    if (hit.length) chosen.set(s.suite, { suite: s.suite, files: hit });
  }
  for (const name of screens) {
    if (!chosen.has(name) && known.some((s) => s.suite === name)) chosen.set(name, { suite: name, files: [] });
  }
  const suites = [...chosen.values()].sort((a, b) => a.suite.localeCompare(b.suite));
  return { grep: grepOf(issues, suites.map((s) => s.suite)), suites };
}

/** The log's lines: the suites chosen and why (the matching files), or smoke only. */
function suiteLines(suites) {
  if (!suites.length) return ['E2E: smoke only (no suite matched the changed files)'];
  return suites.map((s) => `E2E: suite @screen-${s.suite}${s.files.length ? ` (${s.files.join(', ')})` : ' (--screens)'}`);
}

/** The files the branch changed since `base`, repository-relative with forward slashes. */
const changedFiles = (base, root) => changedSince(root, base);

module.exports = {
  changedFiles,
  grepOf,
  selectE2e,
  suiteLines,
};
