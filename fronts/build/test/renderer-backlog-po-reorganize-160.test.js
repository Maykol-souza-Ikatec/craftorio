// fronts/build/views/backlog/backlog-po-reorganize.js: the Product Owner's "Reorganize the roadmap" answer in the
// drawer (#160): its before/after view, the arrangement Apply sends, one Apply at a time and Undo in the toast.
// It runs only inside the Electron renderer, so it is loaded whole into a vm sandbox (as
// renderer-backlog-po-proposals.test.js), with the real RoadmapModel (packages/shared/roadmap-model.js: the
// layout the engine shares). Values coming out of the sandbox are copied through JSON before an assertion.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const pageFileOf = (rel) => require('../../../scripts/source-tree').pageFile(ROOT, rel);
const src = fs.readFileSync(pageFileOf('views/backlog/backlog-po-reorganize.js'), 'utf8');
const modelSrc = fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'roadmap-model.js'), 'utf8');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

const item = (number, status = 'planned', extra = {}) => ({ id: `it${number}`, workflow: 'feature.yaml', number, issues: [{ number, title: `Issue ${number}` }], status, ...extra });
// s1 holds a running item; s2 and s3 hold planned items only; s9 is the refactor stage waiting (#435)
const ROADMAP = {
  stages: [
    { id: 's1', name: 'Now', items: [item(4, 'running', { runId: 'r4' }), item(1)] },
    { id: 's2', name: 'Next', items: [item(2)] },
    { id: 's3', name: 'Later', items: [item(3)] },
    { id: 's9', name: 'Refactor', disabled: true, waiting: true, items: [item(9)] },
  ],
};

function load({ roadmap = ROADMAP, reorganizeRoadmap } = {}) {
  const calls = { reorganize: [], undo: [], toasts: [] };
  const sandbox = {
    esc,
    state: { workflows: [] },
    errMsg: (e) => String(e?.message || e),
    api: {
      reorganizeRoadmap: async (projectId, arrangement) => {
        calls.reorganize.push(plain({ projectId, arrangement }));
        return reorganizeRoadmap ? reorganizeRoadmap() : { roadmap, edit: { id: 'e1' } };
      },
      undoRoadmap: async (projectId, editId) => { calls.undo.push(`${projectId}:${editId}`); return { roadmap }; },
    },
    showToast: (text, _kind, _a, _b, opts) => calls.toasts.push({ text: String(text), run: opts?.action?.run || null }),
  };
  sandbox.window = sandbox;
  sandbox.window.BacklogActions = { data: () => ({ roadmap }), showRoadmap: () => {}, projectId: () => 'p1' };
  sandbox.window.StatusPill = { statusLabel: (s) => String(s) };
  sandbox.window.BacklogPoOptions = { workflowTitle: (_w, file) => String(file || '') };
  vm.createContext(withI18n(sandbox));
  vm.runInContext(modelSrc, sandbox);
  vm.runInContext(src, sandbox);
  return { R: sandbox.window.BacklogPoReorganize, calls };
}

const ctxOf = (messages) => ({ messages, projectId: 'p1', busy: false, issueOf: () => null, render: () => {} });
const clickApply = (index) => ({ target: { closest: (sel) => (sel === '[data-reorganize-apply]' ? { closest: () => ({ dataset: { msg: String(index) } }) } : null) } });
const settle = () => new Promise((r) => setTimeout(r, 0));
const merged = { name: 'Login', issues: [1, 2, 3], workflow: 'feature.yaml', stage: 1, reason: 'One area.' };

test('arrangementOf sends the answer\'s seen when it has one', () => {
  const { R } = load();
  const out = plain(R.arrangementOf(ROADMAP.stages, [merged], ['it1', 'it2']));
  assert.deepEqual(out.seen, ['it1', 'it2']);
});

test('arrangementOf falls back to the planned items drawn for an older answer without seen', () => {
  const { R } = load();
  const out = plain(R.arrangementOf(ROADMAP.stages, [merged]));
  assert.deepEqual(out.seen, ['it1', 'it2', 'it3']);
});

test('arrangementOf: a merge is a new item in the first planned-only stage, a group that is one planned item keeps its id', () => {
  const { R } = load();
  const out = plain(R.arrangementOf(ROADMAP.stages, [
    { ...merged, issues: [1, 2] },
    { name: 'Docs', issues: [3], workflow: 'feature.yaml', stage: 2, itemId: 'it3' },
  ], []));
  assert.deepEqual(out.stages.map((s) => [s.id || null, s.items.map((x) => x.id || null), s.items.map((x) => x.issues.join(','))]), [
    ['s2', [null], ['1,2']],
    ['s3', ['it3'], ['3']],
  ]);
});

test('the "after" puts a new stage before the refactor stage waiting, as the engine does', () => {
  const roadmap = { stages: [{ id: 's2', name: 'Next', items: [item(1), item(2)] }, ROADMAP.stages[3]] };
  const { R } = load({ roadmap });
  const msg = { ts: 't1', mode: 'reorganize', answer: { summary: 'x', groups: [
    { name: 'Login', issues: [1], workflow: 'feature.yaml', stage: 1, itemId: 'it1' },
    { name: 'Docs stage', issues: [2], workflow: 'feature.yaml', stage: 2, itemId: 'it2' },
  ] } };
  const html = R.html(msg, 0, ctxOf([msg]));
  const after = html.slice(html.indexOf('data-testid="po-reorganize-after"'));
  assert.ok(after.includes('Docs stage'), 'the new stage is drawn');
  assert.ok(after.indexOf('Docs stage') < after.indexOf('Refactor'), 'the new stage comes before the refactor stage');
});

test('the "after" keeps the running item, marks the merge and the stages that go', () => {
  const { R } = load();
  const msg = { ts: 't2', mode: 'reorganize', answer: { summary: 'x', groups: [merged] } };
  const html = R.html(msg, 0, ctxOf([msg]));
  const after = html.slice(html.indexOf('data-testid="po-reorganize-after"'));
  assert.match(after, /data-status="running" data-change="unchanged"/);
  assert.match(after, /data-change="merged"/);
  assert.equal((after.match(/data-testid="po-reorganize-stage" data-change="removed"/g) || []).length, 1, 'the planned-only stage left empty goes');
  assert.match(html, /data-testid="po-reorganize-apply"/);
});

test('nothing planned: only the note, no Apply', () => {
  const { R } = load();
  const msg = { ts: 't3', mode: 'reorganize', answer: { summary: 'x', groups: [], nothingPlanned: true } };
  const html = R.html(msg, 0, ctxOf([msg]));
  assert.match(html, /data-testid="po-reorganize-empty"/);
  assert.equal(html.includes('po-reorganize-apply'), false);
});

test('two clicks in a row on Apply send one reorganization', async () => {
  const { R, calls } = load();
  const msg = { ts: 't4', mode: 'reorganize', answer: { summary: 'x', groups: [merged], seen: ['it1', 'it2', 'it3'] } };
  const ctx = ctxOf([msg]);
  R.html(msg, 0, ctx);
  assert.equal(R.onClick(clickApply(0), ctx), true);
  assert.equal(R.onClick(clickApply(0), ctx), true);
  await settle();
  assert.equal(calls.reorganize.length, 1);
  assert.deepEqual(calls.reorganize[0].arrangement.seen, ['it1', 'it2', 'it3']);
});

test('Apply shows a toast whose Undo undoes the edit it made', async () => {
  const { R, calls } = load();
  const msg = { ts: 't5', mode: 'reorganize', answer: { summary: 'x', groups: [merged] } };
  const ctx = ctxOf([msg]);
  R.html(msg, 0, ctx);
  R.onClick(clickApply(0), ctx);
  await settle();
  assert.equal(calls.toasts.length, 1);
  assert.equal(typeof calls.toasts[0].run, 'function');
  await calls.toasts[0].run();
  assert.deepEqual(calls.undo, ['p1:e1']);
});

test('a refused Apply shows the error and can be tried again', async () => {
  const { R, calls } = load({ reorganizeRoadmap: async () => { throw new Error('An item was planned since the proposal.'); } });
  const msg = { ts: 't6', mode: 'reorganize', answer: { summary: 'x', groups: [merged] } };
  const ctx = ctxOf([msg]);
  R.html(msg, 0, ctx);
  R.onClick(clickApply(0), ctx);
  await settle();
  const html = R.html(msg, 0, ctx);
  assert.match(html, /planned since the proposal/);
  assert.equal(/data-testid="po-reorganize-apply"[^>]*disabled/.test(html), false);
  assert.equal(calls.toasts.length, 0);
});
