// #203: the review's security findings split by the gate rule, as two template filters
// (packages/engine/engine/run/templates.js), reached through the engine's evaluator:
// - `security_blockers`: the findings that send the run back to develop: severity critical or high AND
//   confidence high AND a non-empty (trimmed) exploit scenario;
// - `security_notes`: every other one (never blocking: the run summary, the PR body, the Security tab).
// Both give an empty list for a null or missing input. Tests written before the code.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const { evalExpr, render } = require('../../engine/workflow');

const EXPLOIT = 'GET /orders/42 as another user returns that user\'s order';
const f = (id, severity, confidence, exploit = EXPLOIT) => ({ cwe: id, severity, confidence, exploit, file: 'src/routes/orders.js', line: 12, fix: 'check the owner' });

const FINDINGS = [
  f('A', 'critical', 'high'),
  f('B', 'high', 'high'),
  f('C', 'critical', 'medium'),
  f('D', 'medium', 'high'),
  f('E', 'low', 'high'),
  f('F', 'critical', 'high', ''),
  f('G', 'high', 'high', '   '),
  { cwe: 'H', severity: 'critical', confidence: 'high', file: 'src/a.js', line: 1, fix: 'x' },
  f('I', 'high', 'low'),
];

const ids = (filter, findings) => JSON.parse(render(`{{ findings | ${filter} | to_json }}`, { findings })).map((x) => x.cwe).join(',');

test('#203 security_blockers keeps a critical finding with high confidence and an exploit', () => {
  assert.equal(ids('security_blockers', [f('A', 'critical', 'high')]), 'A');
});

test('#203 security_blockers keeps a high finding with high confidence and an exploit', () => {
  assert.equal(ids('security_blockers', [f('B', 'high', 'high')]), 'B');
});

test('#203 security_blockers drops a critical finding whose confidence is medium or low', () => {
  assert.equal(ids('security_blockers', [f('C', 'critical', 'medium'), f('I', 'high', 'low')]), '');
});

test('#203 security_blockers drops medium and low severities even with high confidence', () => {
  assert.equal(ids('security_blockers', [f('D', 'medium', 'high'), f('E', 'low', 'high')]), '');
});

test('#203 security_blockers drops a critical, high-confidence finding with an empty, blank or missing exploit', () => {
  assert.equal(ids('security_blockers', FINDINGS.filter((x) => ['F', 'G', 'H'].includes(x.cwe))), '');
});

test('#203 security_blockers over a mixed list keeps exactly the blocking ones', () => {
  assert.equal(ids('security_blockers', FINDINGS), 'A,B');
});

test('#203 security_notes is the complement: every finding that does not block', () => {
  assert.equal(ids('security_notes', FINDINGS), 'C,D,E,F,G,H,I');
});

test('#203 security_blockers and security_notes are empty lists for a null or missing input', () => {
  assert.equal(render('{{ none | security_blockers | to_json }}', { none: null }), '[]');
  assert.equal(render('{{ none | security_notes | to_json }}', { none: null }), '[]');
  // evalExpr answers a boolean (transition conditions rely on it)
  assert.equal(evalExpr('missing | security_blockers | length', {}), false);
  assert.equal(evalExpr('missing | security_notes | length', {}), false);
});

test('#203 security_blockers works in a transition condition', () => {
  assert.equal(!!evalExpr('(output.security_findings or []) | security_blockers | length', { output: { security_findings: [f('A', 'critical', 'high')] } }), true);
  assert.equal(!!evalExpr('(output.security_findings or []) | security_blockers | length', { output: { security_findings: [f('D', 'medium', 'high')] } }), false);
});
