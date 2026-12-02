// fronts/build/views/run/run-security-notes.js (#203): the review's security notes on the Run screen's summary and
// their one-click send to the Security tab. Renderer-only, so the file runs in a sandbox with stubbed app.js globals.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..'), rel);
const src = fs.readFileSync(pageFileOf('views/run/run-security-notes.js'), 'utf8');

function load(events, api = {}) {
  const toasts = [];
  const sandbox = {
    state: { runs: new Map([['r1', { events }]]) },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    t: (k) => k,
    api,
    showToast: (...a) => toasts.push(a),
    errMsg: (e) => String(e?.message || e),
  };
  vm.createContext(sandbox);
  vm.runInContext(`${src}\nthis.h = { securityNotesOf, securityNotesHtml, mountSecurityNotes };`, sandbox);
  return { ...sandbox.h, toasts };
}

const NOTE = { cwe: 'CWE-79', severity: 'medium', confidence: 'medium', exploit: 'x', file: 'src/a.js', line: 12, fix: 'Encode <it>' };
const finished = (stepId, output) => ({ type: 'step.finished', step_id: stepId, output });

test('the last review round leads: fan-out (results.reviewer), flat and refactor review shapes', () => {
  const { securityNotesOf } = load([
    finished('code_review', { results: { reviewer: { security_findings: [{ ...NOTE, cwe: 'CWE-1' }] } } }),
    finished('develop', { security_findings: [{ ...NOTE, cwe: 'CWE-2' }] }),
    finished('code_review', { security_findings: [NOTE] }),
  ]);
  assert.deepEqual(securityNotesOf('r1').map((f) => f.cwe), ['CWE-79']);
  assert.deepEqual(load([finished('review', { security_findings: [NOTE] })]).securityNotesOf('r1').length, 1);
});

test('no section without a finding; a note reads its CWE, severity and file:line, escaped', () => {
  assert.equal(load([finished('code_review', { results: { reviewer: { security_findings: [] } } })]).securityNotesHtml('r1'), '');
  assert.equal(load([]).securityNotesHtml('r1'), '');
  const html = load([finished('code_review', { security_findings: [NOTE] })]).securityNotesHtml('r1');
  assert.match(html, /data-testid="security-notes"/);
  assert.match(html, /data-testid="security-note"/);
  assert.match(html, /CWE-79[\s\S]*medium[\s\S]*src\/a\.js:12/);
  assert.doesNotMatch(html, /<it>/);
  assert.doesNotMatch(html, /data-sent/);
});

test('one click sends the note once; then it reads sent and its button is disabled', async () => {
  const calls = [];
  const h = load([finished('code_review', { security_findings: [NOTE] })], { addSecurityReviewFinding: async (o) => { calls.push(o); return {}; } });
  const button = { dataset: { securityNote: '0' }, disabled: false };
  const box = { querySelectorAll: () => [button] };
  let redrawn;
  const done = new Promise((resolve) => { redrawn = resolve; });
  h.mountSecurityNotes(box, { id: 'r1', projectId: 'p1' }, redrawn);
  button.onclick();
  button.onclick();
  await done;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].projectId, 'p1');
  assert.equal(calls[0].runId, 'r1');
  assert.equal(calls[0].finding.cwe, 'CWE-79');
  const html = h.securityNotesHtml('r1');
  assert.match(html, /data-sent="true"/);
  assert.match(html, /data-testid="security-note-send" disabled/);
});

test('a failed send says so and lets the owner try again', async () => {
  const h = load([finished('code_review', { security_findings: [NOTE] })], { addSecurityReviewFinding: async () => { throw new Error('nope'); } });
  const button = { dataset: { securityNote: '0' }, disabled: false };
  let redrawn;
  const done = new Promise((resolve) => { redrawn = resolve; });
  h.mountSecurityNotes({ querySelectorAll: () => [button] }, { id: 'r1', projectId: 'p1' }, redrawn);
  button.onclick();
  await done;
  assert.equal(h.toasts.length, 1);
  assert.doesNotMatch(h.securityNotesHtml('r1'), /data-sent|disabled/);
});
