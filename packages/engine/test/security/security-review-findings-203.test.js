// #203: the review's non-blocking security notes can be filed in the Security tab as findings "from the
// review" (packages/engine/domains/security/security-findings.js). Tests written before the code.
//
// Contract chosen here (next to applyRun, the tools' merge):
//   applyReview(state, { findings, runId, visibility, now }) → state
// - adds each non-blocking review security finding (the gate's rule: a critical/high, high-confidence one
//   with an exploit blocks and goes back to develop, so it is not added) as a store finding with
//   `kind: 'code'`, `source: 'review'`, `rule` and `ids` the CWE, its severity, file, line and the run id;
// - `private: true` when the repository is public or its visibility is unknown/missing (#158: never a public
//   issue), `private: false` for a private one;
// - the same note from two review rounds is one finding; it never marks a tool's finding fixed.
// The module and its new export are loaded inside each test so the file loads before the code exists.
const test = require('node:test');
const assert = require('node:assert/strict');

const mod = () => require('../../domains/security/security-findings');
const NOW = new Date('2026-12-01T10:00:00Z');
const NOTE = { cwe: 'CWE-79', severity: 'medium', confidence: 'high', exploit: 'A display name holding a script tag runs in another user\'s profile page', file: 'src/views/profile.js', line: 42, fix: 'escape the name' };
const LOW_CONFIDENCE = { cwe: 'CWE-639', severity: 'critical', confidence: 'low', exploit: 'Maybe another user\'s invoice can be read', file: 'src/routes/invoices.js', line: 18, fix: 'check the owner' };
const BLOCKER = { cwe: 'CWE-89', severity: 'critical', confidence: 'high', exploit: "GET /orders?id=1' OR '1'='1 returns every order", file: 'src/db/orders.js', line: 30, fix: 'use a parameterized query' };

function apply(findings, visibility, state) {
  const { applyReview, emptyState } = mod();
  assert.equal(typeof applyReview, 'function', 'security-findings exports applyReview');
  return applyReview(state || emptyState(), { findings, runId: 'run-203', visibility, now: NOW });
}
const list = (state) => Object.values(state.findings);

test('#203 applyReview is exported by security-findings', () => {
  assert.equal(typeof mod().applyReview, 'function');
});

test('#203 applyReview adds a review note as a finding from the review with its CWE, severity, file, line and run', () => {
  const [f] = list(apply([NOTE], 'private'));
  assert.ok(f, 'one finding added');
  assert.equal(f.source, 'review');
  assert.equal(f.kind, 'code');
  assert.equal(f.rule, 'CWE-79');
  assert.equal((f.ids || []).includes('CWE-79'), true);
  assert.equal(f.severity, 'medium');
  assert.equal(f.file, 'src/views/profile.js');
  assert.equal(f.line, 42);
  assert.equal(f.runId, 'run-203');
  assert.equal(typeof f.id, 'string');
});

test('#203 applyReview marks a public repository\'s review finding private', () => {
  const [f] = list(apply([NOTE], 'public'));
  assert.equal(f.private, true);
});

test('#203 applyReview marks the finding private when the visibility is unknown or missing', () => {
  assert.equal(list(apply([NOTE], 'unknown'))[0].private, true);
  assert.equal(list(apply([NOTE], undefined))[0].private, true);
});

test('#203 applyReview keeps a private repository\'s review finding not private', () => {
  assert.equal(list(apply([NOTE], 'private'))[0].private, false);
});

test('#203 applyReview adds every non-blocking note and leaves out a blocking finding', () => {
  const found = list(apply([NOTE, LOW_CONFIDENCE, BLOCKER], 'private'));
  assert.equal(found.length, 2);
  assert.equal(found.map((f) => f.rule).sort().join(','), 'CWE-639,CWE-79');
});

test('#203 applyReview of the same note in two review rounds keeps one finding', () => {
  const once = apply([NOTE], 'private');
  const twice = apply([NOTE], 'private', once);
  assert.equal(list(twice).length, 1);
});

test('#203 applyReview never marks a tool\'s finding fixed', () => {
  const { applyRun, emptyState, view } = mod();
  const state = applyRun(emptyState(), { toolId: 'gitleaks', raws: [{ kind: 'secret', rule: 'generic-api-key', file: 'src/config.js', line: 3, commit: 'abcdef1234567890', ids: [], severity: 'high', title: 'secret' }], runStamp: 's1', now: NOW });
  apply([NOTE], 'private', state);
  const { counts } = view(state, { now: NOW });
  assert.equal(counts.fixed, 0);
  assert.equal(counts.open, 2);
});

test('#203 applyReview with no findings changes nothing', () => {
  assert.equal(list(apply([], 'private')).length, 0);
  assert.equal(list(apply(null, 'private')).length, 0);
});
