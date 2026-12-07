// The failing scenarios of an E2E run, as a Markdown list (e2e-nightly.yml's issue "Nightly E2E failed
// on main", owner decision of 2026-12-07): reads Playwright's JSON report (playwright.config.js,
// default .test-output/e2e/results.json) and prints one line per failed spec, `- <file> › <title>`
// (Playwright's `ok: false`: failed, timed out or interrupted; a flaky spec that passed on retry is ok).
// No report, or one that does not parse: a line saying so, never an error (the issue still opens).
//   node scripts/e2e-failures.js [results.json]
//   failures(report) → [{ file, title }]

'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_RESULTS = path.join(__dirname, '..', '.test-output', 'e2e', 'results.json');

/** The specs of a Playwright JSON report whose `ok` is false, with their file and full title. */
function failures(report) {
  const out = [];
  const walk = (suite, titles) => {
    const here = suite.title && !/\.(feature|spec)\.js$|\.feature$/.test(suite.title) ? [...titles, suite.title] : titles;
    for (const spec of suite.specs || []) {
      if (spec.ok === false) out.push({ file: spec.file || suite.file || '', title: [...here, spec.title].join(' › ') });
    }
    for (const child of suite.suites || []) walk(child, here);
  };
  for (const s of report?.suites || []) walk(s, []);
  return out;
}

/** The Markdown list, or a line saying why there is none. */
function markdown(file = DEFAULT_RESULTS) {
  let report;
  try { report = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    return `- (no readable E2E report at ${path.relative(process.cwd(), file) || file}: ${String(e.message).split('\n')[0]}; see the run's log)`;
  }
  const list = failures(report);
  if (!list.length) return '- (the report lists no failed scenario: the run failed before or outside the scenarios; see the run\'s log)';
  return list.map((f) => `- \`${f.file}\` › ${f.title}`).join('\n');
}

if (require.main === module) console.log(markdown(process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_RESULTS));

module.exports = {
  failures,
  markdown,
};
