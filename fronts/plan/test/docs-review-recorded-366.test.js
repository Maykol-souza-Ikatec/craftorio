// #366 the write-doc review kept for later (developer's own tests, beside the acceptance tests):
// - the service records the reviewer's output and the commits it read at the end of the `review` step
//   (<runDir>/docs-review.json) and docs:changes returns it as `review` (packages/engine/fronts/plan/channels/docs.js);
// - DocsChanges.recorded(shownVisit, ch): the verdict to show once, the commits that replace reviewedAt's guess;
// - DocModel.itemState: a run waiting at an edit gate that signs off (gate.signoff) is `draft-reviewed`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { makeRepo } = require('@craftorio/engine/test/repo-workflow-fixtures-485');
const DocsChanges = require('../views/docs/docs-changes.js');
const DocModel = require('@craftorio/shared/doc-model');

const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
// lines: 1-9 front matter, 10 blank, 11 title, 12 blank, 13 heading, 14 blank, 15 the problem
const INTENT = `${fm({ item: 'write-doc', stage: 'intent', status: 'draft', date: '2026-12-06', translation: 'intent.pt-BR.md', a: 'b', c: 'd' })}
# Intent: write doc

## Problem

People lose track.
`;
const INTENT_PT = `${fm({ item: 'write-doc', stage: 'intent', status: 'draft', date: '2026-12-06', source: 'intent.md', a: 'b', c: 'd' })}
# Intenção: write doc

## Problema

As pessoas se perdem.
`;

function setup(t) {
  const r = makeRepo(t, { 'docs/work/write-doc/intent.md': INTENT, 'docs/work/write-doc/intent.pt-BR.md': INTENT_PT });
  r.git('config', 'user.name', 'Test');
  r.git('config', 'user.email', 'test@example.com');
  r.git('config', 'core.autocrlf', 'false');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-run-366-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const events = new EventEmitter();
  const run = { runId: 'r1', projectId: 'p1', status: 'running', wf: { metadata: { name: 'write-doc' } }, inputs: { item: 'write-doc', document: 'intent', project_path: r.dir }, worktree: { workDir: r.dir } };
  const channels = require('@craftorio/engine/fronts/plan/channels/docs')({ events, active: new Map([['r1', run]]), runFolder: () => folder });
  const emit = (ev) => events.emit('run:event', { run_id: 'r1', ...ev });
  const changes = () => channels.find((c) => c.channel === 'docs:changes').fn({ projectId: 'p1', item: 'write-doc', doc: 'intent', base: null, runId: 'r1' });
  const request = (id, text) => channels.find((c) => c.channel === 'docs:apply-request').fn({
    projectId: 'p1', item: 'write-doc', doc: 'intent', messageId: id, request: text, runId: 'r1',
    source: { lines: { start: 15, end: 15 }, text }, translation: { lines: { start: 15, end: 15 }, text: `PT ${text}` },
  });
  const undo = (commit) => channels.find((c) => c.channel === 'docs:undo').fn({ projectId: 'p1', commit, runId: 'r1' });
  return { emit, changes, request, undo, folder };
}

const OUTPUT = { score: 8, summary: 'Clear.', notes: [{ anchor: 'intent-problem', severity: 'minor', text: 'Name who.' }], checks: [] };

test('#366 the review step\'s end is recorded with the commits it read, and docs:changes returns it', (t) => {
  const { emit, changes, request, folder } = setup(t);
  emit({ type: 'step.started', step_id: 'draft' });
  const c1 = request('m-1', 'People lose track of runs.').commit;
  emit({ type: 'step.finished', step_id: 'review', visit: 1, output: OUTPUT });
  assert.equal(fs.existsSync(path.join(folder, 'docs-review.json')), true);
  const ch = changes();
  assert.deepEqual([ch.review.visit, ch.review.output.score, ch.review.reviewed], [1, 8, [c1]]);
});

test('#366 a change made after the review is not among the commits it read, a change it read is (marked or not)', (t) => {
  const { emit, changes, request } = setup(t);
  emit({ type: 'step.started', step_id: 'draft' });
  request('m-1', 'People lose track of runs.');
  emit({ type: 'step.finished', step_id: 'review', visit: 1, output: OUTPUT });
  assert.equal(DocsChanges.changedSince(changes().changes, changes().review.reviewed), false);
  request('m-2', 'People lose track of their runs.');
  assert.equal(DocsChanges.changedSince(changes().changes, changes().review.reviewed), true);
  // Review again: the reviewer reads the text as it is, the person's unmarked change included
  emit({ type: 'step.finished', step_id: 'review', visit: 2, output: OUTPUT });
  const ch = changes();
  assert.deepEqual([ch.review.visit, DocsChanges.changedSince(ch.changes, ch.review.reviewed)], [2, false]);
});

// test writer: the reviewer's case (3), undo after the review. The text the reviewer read had the change; undoing it
// changes the text after the verdict, so the verdict is "before your changes" (the issue: "once the text changed after
// the review"). Undoing a change made after the review brings back the text it read.
test('#366 undoing, after the review, a change the reviewer read marks the text as changed since the review', (t) => {
  const { emit, changes, request, undo } = setup(t);
  emit({ type: 'step.started', step_id: 'draft' });
  const c1 = request('m-1', 'People lose track of runs.').commit;
  emit({ type: 'step.finished', step_id: 'review', visit: 1, output: OUTPUT });
  undo(c1);
  const ch = changes();
  assert.deepEqual(ch.changes.map((c) => c.undone), [true]);
  assert.equal(DocsChanges.changedSince(ch.changes, ch.review.reviewed), true);
});

test('#366 undoing a change made after the review brings back the reviewed text: not changed since the review', (t) => {
  const { emit, changes, request, undo } = setup(t);
  emit({ type: 'step.started', step_id: 'draft' });
  request('m-1', 'People lose track of runs.');
  emit({ type: 'step.finished', step_id: 'review', visit: 1, output: OUTPUT });
  const c2 = request('m-2', 'People lose track of their runs.').commit;
  undo(c2);
  const ch = changes();
  assert.equal(DocsChanges.changedSince(ch.changes, ch.review.reviewed), false);
});

test('#366 no review yet: docs:changes has no review', (t) => {
  const { emit, changes } = setup(t);
  emit({ type: 'step.started', step_id: 'draft' });
  assert.equal('review' in changes(), false);
});

test('#366 DocsChanges.recorded shows a verdict once per visit and gives the commits it read', () => {
  const ch = { review: { visit: 2, output: OUTPUT, reviewed: ['c1'] } };
  assert.deepEqual(DocsChanges.recorded(undefined, ch), { show: ch.review, reviewed: ['c1'] });
  assert.deepEqual(DocsChanges.recorded(2, ch), { show: null, reviewed: ['c1'] });
  assert.deepEqual(DocsChanges.recorded(1, { review: { visit: 1, output: OUTPUT } }), { show: null, reviewed: null });
  assert.deepEqual(DocsChanges.recorded(undefined, {}), { show: null, reviewed: null });
});

test('#366 a run at the edit gate after the review is draft-reviewed, its sign-off first; a run started before #366 keeps its states', () => {
  const docs = [{ doc: 'intent', file: 'docs/work/x/intent.md', status: 'draft' }];
  const at = (doc, gate, review) => DocModel.itemState({ item: 'x', docs, runId: 'r1', runDoc: doc, runStatus: 'waiting', runStep: 'edit', gate, review });
  const intent = at('intent', { step: 'edit', signoff: true }, { score: 8, notes: 2 });
  assert.deepEqual([intent.state, intent.filter, intent.actions, intent.stages.intent.key], ['draft-reviewed', 'you', ['accept', 'edit'], 'draft_reviewed']);
  assert.deepEqual(at('spec', { step: 'edit', signoff: true }, { score: 8, notes: 0 }).actions, ['signoff', 'edit']);
  assert.equal(at('intent', { step: 'edit' }, { score: 6, notes: 3 }).state, 'sent-back');
  assert.equal(at('intent', { step: 'edit' }).state, 'draft-ready');
});
