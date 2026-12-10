// #438 (acceptance tests, written before the code): the run chat's gate (views/runchat/runchat.js) carries the
// gate's fixed shape and highlights the recommended answer, wherever it sits; today the first one is
// (`primary: !it.resolved && i === 0`).
// Seams: RunChatModel (views/runchat/run-chat-model.js) fed approval.requested, and runchat.js's gateHtml /
// gateSummaryHtml evaluated in a vm sandbox with app.js's esc and the real packages/ui-kit/gate-panel.js, as
// packages/ui-kit/test/run-kit/gate-oracle-183.test.js does.
// The names these tests assume: the chat's gate item keeps `shape` (the approval.requested event's); each answer
// button has data-choice, the highlighted one the class `primary`, the recommended one data-recommended="true"
// (new). Only strings and booleans are compared.
const test = require('node:test');
const assert = require('node:assert/strict');
const { withRegistries } = require('@craftorio/ui-kit/test/page-registries');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { RunChatModel } = require('../../views/runchat/run-chat-model');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { pageFile } = require('../../../../scripts/source-tree');
const appSrc = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => fs.readFileSync(path.join(ROOT, 'packages', 'ui-kit', f), 'utf8')).join('\n');
const gateSrc = fs.readFileSync(path.join(ROOT, 'packages', 'ui-kit', 'gate-panel.js'), 'utf8');
const runchatSrc = fs.readFileSync(pageFile(ROOT, 'views/runchat/runchat.js'), 'utf8');

const RUN_ID = '20261207-100000-abcd1234';
const SHAPE = {
  what: 'The build ran out of disk space twice.',
  recommend: { option: 'stop', reason: 'the same error came back after the fix round.' },
  options: [
    { id: 'go_on', label: 'Go on anyway', consequence: 'the tests run on a red build.' },
    { id: 'retry', label: 'Retry the build', consequence: 'the build runs again on the same branch.' },
    { id: 'stop', label: 'Stop the run', consequence: 'the run ends and the branch keeps the work.' },
  ],
  details: ['Error: ENOSPC', 'Rounds: 2 of 2'],
};
const CHOICES = [{ id: 'go_on', label: 'Go on anyway' }, { id: 'retry', label: 'Retry the build' }, { id: 'stop', label: 'Stop the run' }];
const BRIEF = { headline: 'The build ran out of disk space twice.', body: '', recommendation: { source: 'workflow', answer: 'stop', label: 'Stop the run', reason: 'the same error came back after the fix round.' }, options: [] };

test('#438 run chat model: the gate item keeps the shape approval.requested carries', () => {
  const m = new RunChatModel();
  m.apply({ seq: 0, type: 'workflow.started', run_id: RUN_ID, workflow: 'fixture', ts: '2026-12-07T10:00:00.000Z' });
  m.apply({ seq: 1, type: 'approval.requested', run_id: RUN_ID, approval_id: 'a1', step_id: 'build_failed', message: 'The build failed.', choices: CHOICES, brief: BRIEF, shape: SHAPE, ts: '2026-12-07T10:00:01.000Z' });
  const gate = m.items.find((i) => i.kind === 'gate');
  assert.ok(gate, 'a gate item');
  assert.deepEqual(JSON.parse(JSON.stringify(gate.shape ?? null)), SHAPE);
});

// runchat.js's gateHtml in a sandbox with the real gate-panel.js
function gateHtmlOf() {
  const esc = /const esc = \(s\) => [^\n]+/.exec(appSrc)?.[0];
  assert.ok(esc, 'esc not found in app.js: the source moved');
  const fn = /\n {2}function gateHtml\(it\) \{[\s\S]*?\n {2}\}/.exec(runchatSrc)?.[0];
  assert.ok(fn, 'gateHtml not found in views/runchat/runchat.js: the source moved');
  const summary = /\n {2}function gateSummaryHtml\(it, open, full\) \{[\s\S]*?\n {2}\}/.exec(runchatSrc)?.[0];
  assert.ok(summary, 'gateSummaryHtml not found in views/runchat/runchat.js: the source moved');
  const sandbox = {
    state: { runs: new Map([[RUN_ID, { run: { run_id: RUN_ID, mock: true }, events: [] }]]) },
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    api: {},
    chat: { live: true, runId: RUN_ID },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  withI18n(sandbox);
  withRegistries(sandbox); // scripts register into PageBoot and Actions at load (#245)
  vm.createContext(sandbox);
  vm.runInContext(esc, sandbox);
  vm.runInContext(gateSrc, sandbox);
  vm.runInContext(
    'const md = (t) => `<pre>${esc(t)}</pre>`; const clock = () => "10:00";'
    + 'const stepTag = (s) => `<span class="rc-step">${esc(s)}</span>`; const speakerAvatar = () => "";'
    + `${summary}\n${fn}\nthis.gateHtml = gateHtml;`,
    sandbox,
  );
  return sandbox.gateHtml;
}

// each answer button of the html → [choice id, highlighted, recommended]
function buttonsOf(html) {
  return [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]).filter((b) => /data-choice="/.test(b)).map((b) => [
    /data-choice="([^"]*)"/.exec(b)[1],
    /class="[^"]*\bprimary\b[^"]*"/.test(b),
    /data-recommended="true"/.test(b),
  ]);
}

const item = () => ({
  id: 'g1', kind: 'gate', approvalId: 'a1', stepId: 'build_failed', ts: Date.parse('2026-12-07T10:00:01.000Z'),
  message: 'The build failed.', choices: CHOICES, feedback: null, brief: BRIEF, shape: SHAPE, supervisor: null, report: '',
});

test('#438 run chat: the recommended answer (Stop, the last) is the highlighted one, not the first', () => {
  const html = gateHtmlOf()(item());
  assert.deepEqual(buttonsOf(html).map(([id, primary]) => [id, primary]), [['go_on', false], ['retry', false], ['stop', true]]);
});

test('#438 run chat: only the recommended answer is marked data-recommended="true"', () => {
  const html = gateHtmlOf()(item());
  assert.deepEqual(buttonsOf(html).map(([id, , rec]) => [id, rec]), [['go_on', false], ['retry', false], ['stop', true]]);
});
