// The exploratory suite's report per battery code (#222, docs/agents/testing/exploratory.md):
//   node scripts/exploratory/report.js [results.json]
// reads Playwright's JSON report (default .test-output/e2e/results.json, playwright.config.js) of
// `npm run test:e2e:exploratory` and prints a Markdown table, one row per code (@C12, @P4, @F13…) with how
// many of its scenarios passed, failed and were skipped. A code in several scenarios counts each one; a flaky
// scenario counts as failed (the exploratory project never retries, #362). Exit code 1 when a code failed.

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DEFAULT_RESULTS = path.join(ROOT, '.test-output', 'e2e', 'results.json');
const CODE = /^@?([COPNGLUARF]\d+)$/;
const ORDER = 'CPONGLUARF';

// every spec of the report with its tags (Playwright strips the @ in the JSON report) and its outcome
function specsOf(suite, out = []) {
  for (const spec of suite.specs || []) {
    const statuses = (spec.tests || []).map((t) => t.status);
    const outcome = statuses.length && statuses.every((s) => s === 'skipped') ? 'skipped'
      : statuses.every((s) => s === 'expected' || s === 'skipped') ? 'passed' : 'failed';
    out.push({ title: spec.title, tags: spec.tags || [], outcome });
  }
  for (const child of suite.suites || []) specsOf(child, out);
  return out;
}

/** { <code>: { passed, failed, skipped } } of a Playwright JSON report. */
function tally(report) {
  const rows = {};
  for (const spec of (report.suites || []).flatMap((s) => specsOf(s))) {
    const codes = new Set(spec.tags.map((t) => CODE.exec(t)?.[1]).filter(Boolean));
    for (const code of codes) {
      rows[code] = rows[code] || { passed: 0, failed: 0, skipped: 0 };
      rows[code][spec.outcome]++;
    }
  }
  return rows;
}

const byCode = (a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]) || Number(a.slice(1)) - Number(b.slice(1));

/** The Markdown table of tally()'s rows, codes in the guide's order (C, P, then the paths' letters, F). */
function table(rows) {
  const lines = ['| Code | Passed | Failed | Skipped |', '|---|---:|---:|---:|'];
  for (const code of Object.keys(rows).sort(byCode)) {
    const r = rows[code];
    lines.push(`| ${code} | ${r.passed} | ${r.failed} | ${r.skipped} |`);
  }
  return lines.join('\n');
}

if (require.main === module) {
  const file = path.resolve(process.argv[2] || DEFAULT_RESULTS);
  if (!fs.existsSync(file)) {
    console.error(`no report at ${file}: run npm run test:e2e:exploratory first`);
    process.exit(2);
  }
  const rows = rowsOf(file);
  console.log(table(rows));
  process.exit(Object.values(rows).some((r) => r.failed > 0) ? 1 : 0);
}

/** tally()'s rows of a results file; throws when it is missing or unreadable. */
function rowsOf(file = DEFAULT_RESULTS) {
  return tally(JSON.parse(fs.readFileSync(file, 'utf8')));
}

/** The table of a results file, or null when there is none (the suite died before Playwright wrote it). */
function tableOf(file = DEFAULT_RESULTS) {
  try { return table(rowsOf(file)); } catch { return null; }
}

module.exports = {
  DEFAULT_RESULTS,
  rowsOf,
  table,
  tableOf,
  tally,
};
