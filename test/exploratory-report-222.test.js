// scripts/exploratory/report.js (#222): the exploratory suite's report as a table per battery code, from
// Playwright's JSON report (tags without their @, nested suites, a skipped and a failed scenario).
const test = require('node:test');
const assert = require('node:assert/strict');
const { table, tally } = require('../scripts/exploratory/report');

const spec = (title, tags, ...statuses) => ({ title, tags, tests: statuses.map((status) => ({ status })) });
const REPORT = {
  suites: [{
    specs: [spec('Setup', ['exploratory', 'issue-222', 'C1', 'C6'], 'expected')],
    suites: [{
      specs: [
        spec('No AI', ['exploratory', 'C3', 'C6'], 'unexpected'),
        spec('P1', ['exploratory', 'P1'], 'skipped'),
        spec('F2', ['@exploratory', '@F2'], 'flaky'),
      ],
    }],
  }],
};

test('tally counts each code\'s scenarios as passed, failed or skipped; a flaky one is failed (#222)', () => {
  assert.deepEqual(tally(REPORT), {
    C1: { passed: 1, failed: 0, skipped: 0 },
    C3: { passed: 0, failed: 1, skipped: 0 },
    C6: { passed: 1, failed: 1, skipped: 0 },
    F2: { passed: 0, failed: 1, skipped: 0 },
    P1: { passed: 0, failed: 0, skipped: 1 },
  });
});

test('table lists the codes in the guide\'s order, C before P before F (#222)', () => {
  const lines = table(tally(REPORT)).split('\n');
  assert.equal(lines[0], '| Code | Passed | Failed | Skipped |');
  assert.deepEqual(lines.slice(2).map((l) => l.split('|')[1].trim()), ['C1', 'C3', 'C6', 'P1', 'F2']);
});
