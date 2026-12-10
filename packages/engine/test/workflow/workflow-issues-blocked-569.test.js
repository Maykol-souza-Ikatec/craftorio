// #569 write-doc's file_issues (workflows/write-doc.yaml) that created nothing is not a success: with gh signed out
// the filer answered `filed: []` and "gh is not authenticated", and the run ended as a success while the Documents
// screen waited on "creating… 0 of 5". Now nothing created and nothing already there goes to issues_blocked, a
// yes/no gate whose message has the reason and the next step (sign in, then try again) in the interface's language;
// its approve files again (only the missing issues: the filer skips the ones already there, `existing`), its
// reject ends the run as failed with the reason.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr } = require('../../engine/workflow');
const { render } = require('../../engine/run/templates');

const wf = loadWorkflow(path.join(__dirname, '..', '..', '..', '..', 'workflows', 'write-doc.yaml'));
const stepOf = (id) => wf.steps.find((s) => s.id === id);
const REASON = 'gh is not authenticated: run gh auth login';
const scopeOf = (extra) => ({ inputs: { item: 'write-doc', document: 'plan', git_platform: 'gh' }, steps: { file_issues: { output: { filed: [], reason: REASON, summary: 'No issue was created.' } } }, vars: {}, output: {}, ...extra });
// the first transition whose condition holds
const route = (id, extra) => (stepOf(id).transitions || []).find((x) => x.when === undefined || evalExpr(x.when, scopeOf(extra)));

test('#569 file_issues that created nothing (the CLI signed out) goes to issues_blocked, not to a successful end', () => {
  const tr = route('file_issues', { output: { filed: [], reason: REASON, summary: 'No issue was created.' } });
  assert.equal(tr.goto, 'issues_blocked');
  assert.equal(tr.status, undefined);
});

test('#569 file_issues that found every issue already filed, or filed some, ends as before', () => {
  assert.equal(route('file_issues', { output: { filed: [], existing: [{ number: 3, title: 'T: a' }], summary: 's' } }).goto, 'end');
  assert.equal(route('file_issues', { output: { filed: [{ action: 'created', number: 4, url: 'u', title: 'T: b' }], summary: 's' } }).goto, 'end');
});

test('#569 issues_blocked: a yes/no gate with the reason and the next step; approve tries again, reject fails the run', () => {
  const gate = stepOf('issues_blocked');
  assert.equal(gate.type, 'human_approval');
  assert.equal((gate.choices || []).length, 0, 'a yes/no gate (the Documents screen\'s Try again / Stop as failed)');
  const message = render(gate.message, scopeOf());
  assert.match(message, /gh is not authenticated/, `the reason: ${message}`);
  assert.match(message, /gh auth login/, `the next step: ${message}`);
  assert.match(message, /only the missing issues/, `trying again creates only what is missing: ${message}`);
  assert.equal(route('issues_blocked', { approved: true, rejected: false }).goto, 'file_issues');
  const reject = route('issues_blocked', { approved: false, rejected: true });
  assert.deepEqual([reject.goto, reject.status], ['end', 'failed']);
  assert.match(render(reject.message, scopeOf()), /gh is not authenticated/);
});

test('#569 file_issues looks for the issues already there before creating, and says why when it cannot', () => {
  const prompt = render(stepOf('file_issues').prompt, scopeOf());
  assert.match(prompt, /`existing`/);
  assert.match(prompt, /`reason`/);
  assert.ok(stepOf('file_issues').output_schema.properties.existing, 'the output has `existing`');
});
