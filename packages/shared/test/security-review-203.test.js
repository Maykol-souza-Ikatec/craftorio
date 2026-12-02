// #203: the code review's security gate rule shared by the engine and the Run screen
// (packages/shared/security-review.js): which findings block, the notes of every review round (one per
// CWE + file + line) and the last round's findings, read from the engine's `steps`.
const test = require('node:test');
const assert = require('node:assert/strict');
const rule = require('../security-review');

const XSS = { cwe: 'CWE-79', severity: 'medium', confidence: 'high', exploit: 'A display name with a script tag runs in a profile page', file: 'src/views/profile.js', line: 42, fix: 'escape the name' };
const SQLI = { cwe: 'CWE-89', severity: 'critical', confidence: 'high', exploit: "GET /orders?id=1' OR '1'='1 returns every order", file: 'src/db/orders.js', line: 30, fix: 'parameterized query' };
const CSRF = { cwe: 'CWE-352', severity: 'low', confidence: 'medium', exploit: 'A forged form posts the settings', file: 'src/routes/settings.js', line: 7, fix: 'csrf token' };

const keys = (list) => list.map((f) => `${f.cwe}@${f.file}:${f.line}`).join(',');
const multi = (reviewer, second) => ({ results: { reviewer: { verdict: 'approved', security_findings: reviewer }, ...(second ? { second_reviewer: { verdict: 'approved', security_findings: second } } : {}) } });
const flat = (security) => ({ approved: true, security_findings: security });
const rounds = (id, outputs) => ({ [id]: { output: outputs[outputs.length - 1], outputs, visits: outputs.length } });

test('#203 isBlocker is case-insensitive on severity and confidence', () => {
  assert.equal(rule.isBlocker({ ...SQLI, severity: 'HIGH', confidence: 'High' }), true);
  assert.equal(rule.isBlocker(null), false);
});

test('#203 outputFindings reads both reviewers of a fan-out and a flat step', () => {
  assert.equal(keys(rule.outputFindings(multi([XSS], [SQLI]))), 'CWE-79@src/views/profile.js:42,CWE-89@src/db/orders.js:30');
  assert.equal(keys(rule.outputFindings(flat([CSRF]))), 'CWE-352@src/routes/settings.js:7');
  assert.equal(rule.outputFindings(null).length, 0);
});

test('#203 reviewFindings is the last review round only', () => {
  const steps = rounds('code_review', [multi([SQLI]), multi([XSS])]);
  assert.equal(keys(rule.reviewFindings(steps)), 'CWE-79@src/views/profile.js:42');
  assert.equal(rule.reviewFindings({}).length, 0);
});

test('#203 reviewNotes adds up the notes of every round, one per CWE + file + line, the latest wording kept', () => {
  const reworded = { ...XSS, fix: 'encode the name with the template engine' };
  const steps = rounds('code_review', [multi([XSS, CSRF]), multi([reworded])]);
  const notes = rule.reviewNotes(steps);
  assert.equal(notes.length, 2);
  assert.equal(notes.find((n) => n.cwe === 'CWE-79').fix, 'encode the name with the template engine');
  assert.ok(notes.some((n) => n.cwe === 'CWE-352'), 'the note raised only in round 1 is kept');
});

test('#203 reviewNotes never lists a blocker, nor an earlier note that is a blocker of the last round', () => {
  const escalated = { ...XSS, severity: 'high' };
  const steps = rounds('code_review', [multi([XSS, CSRF]), multi([escalated, SQLI])]);
  assert.equal(keys(rule.reviewNotes(steps)), 'CWE-352@src/routes/settings.js:7');
});

test('#203 reviewNotes counts the second reviewer and reads refactor\'s `review` step', () => {
  assert.equal(keys(rule.reviewNotes(rounds('code_review', [multi([], [CSRF])]))), 'CWE-352@src/routes/settings.js:7');
  assert.equal(keys(rule.reviewNotes(rounds('review', [flat([XSS]), flat([])]))), 'CWE-79@src/views/profile.js:42');
});

test('#203 reviewNotes reads a step with `output` alone (no `outputs`)', () => {
  assert.equal(keys(rule.reviewNotes({ code_review: { output: flat([XSS]), visits: 1 } })), 'CWE-79@src/views/profile.js:42');
});
