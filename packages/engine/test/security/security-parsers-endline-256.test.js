// @ts-check
// #256: the file view marks a finding's whole range, so the parsers keep its end line when the tool gives one.
// Acceptance tests written before the code. Assumed contract (security-parsers.js):
// - parseSemgrep: a result's `end.line` gives the finding `endLine` (a number);
// - a SARIF result's `region.endLine` (Electronegativity's SARIF report) gives `endLine`;
// - a finding with no end line has no different end: `endLine` absent or equal to `line`.
const test = require('node:test');
const assert = require('node:assert/strict');
const parsers = require('../../domains/security/security-parsers');

const semgrep = (start, end) => ({
  results: [{
    check_id: 'javascript.lang.security.audit.eval-detected.eval-detected',
    path: 'src/billing.js',
    start: { line: start, col: 3 },
    ...(end ? { end: { line: end, col: 10 } } : {}),
    extra: { message: 'Detected eval', severity: 'ERROR', metadata: {} },
  }],
});

const sarif = (region) => ({
  version: '2.1.0',
  runs: [{
    tool: { driver: { name: 'Electronegativity' } },
    results: [{ ruleId: 'CONTEXT_ISOLATION_JS_CHECK', level: 'warning', message: { text: 'Review the use of contextIsolation' }, locations: [{ physicalLocation: { artifactLocation: { uri: 'src/main.js' }, region } }] }],
  }],
});

const noOtherEnd = (f) => f.endLine == null || f.endLine === f.line;

test('#256 Semgrep: a result from line 12 to line 15 gives line 12 and endLine 15', () => {
  const [f] = parsers.parseSemgrep(semgrep(12, 15), '');
  assert.deepEqual({ line: f.line, endLine: f.endLine }, { line: 12, endLine: 15 });
});

test('#256 Semgrep: a result with no end has no different end line', () => {
  const [f] = parsers.parseSemgrep(semgrep(7, null), '');
  assert.equal(f.line, 7);
  assert.equal(noOtherEnd(f), true);
});

test('#256 SARIF: a region from startLine 3 to endLine 6 gives line 3 and endLine 6', () => {
  const [f] = parsers.parseElectronegativity(sarif({ startLine: 3, endLine: 6 }), '');
  assert.deepEqual({ line: f.line, endLine: f.endLine }, { line: 3, endLine: 6 });
});

test('#256 SARIF: a region with only startLine has no different end line', () => {
  const [f] = parsers.parseElectronegativity(sarif({ startLine: 9 }), '');
  assert.equal(f.line, 9);
  assert.equal(noOtherEnd(f), true);
});
