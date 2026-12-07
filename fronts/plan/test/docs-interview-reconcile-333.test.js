// #333 review 2: the interview kept by run id is caught up with the run's log when its document is opened again
// (docs.js drops a run's events while its document is not open). The page part of docs-interview.js (controller)
// evaluated in a vm context, with app.js's globals (t, esc, api) and the DOM it touches faked.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', 'views', 'docs', 'docs-interview.js');
const QUESTIONS = [
  { id: 'pain', q: 'O que dói?', options: [{ id: 'a', label: 'A', recommended: true }, { id: 'b', label: 'B' }] },
  { id: 'where', q: 'Onde?', options: [{ id: 'a', label: 'Aqui', recommended: true }, { id: 'b', label: 'Ali' }] },
];

function page(api) {
  const box = { hidden: true, innerHTML: '', dataset: {}, addEventListener() {}, classList: { toggle() {} } };
  const sandbox = {
    structuredClone, console,
    esc: (s) => String(s),
    t: (k, p) => (p ? `${k} ${JSON.stringify(p)}` : k),
    api,
    document: { querySelector: (sel) => (sel === '#docs-interview-box' ? box : null) },
    DocsRun: { RUN_ENDED: ['run.finished', 'run.failed', 'run.cancelled'] },
    DocsPanels: { nextStepBar: () => '' },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(FILE, 'utf8'), sandbox);
  return sandbox.DocsInterview;
}

const tick = () => new Promise((r) => setImmediate(r));
const doc = (extra = {}) => ({ runId: 'r1', item: 'i1', doc: 'intent', data: { source: { markdown: '# x\n' } }, events: [], messages: [], problems: [], gate: null, ...extra });

// the interview asked, then the document opened again (another object, as docs.js's openDoc builds) after `left`
async function reopened(api, left) {
  const m = page(api);
  const docs = { open: null, projectId: 'p' };
  const c = m.controller({ docs, renderGate() {}, error() {}, reload: async () => {} });
  const first = doc();
  docs.open = first;
  c.event(first, { type: 'step.finished', step_id: 'interview', output: { understanding: 'U1', questions: QUESTIONS } });
  left(first.interview, m);
  c.clear(); // the list
  const again = doc();
  docs.open = again;
  return { m, c, again };
}

test('#333 reopened after the draft finished while left: the ready card, not "Writing the draft"', async () => {
  const events = [
    { type: 'approval.requested', step_id: 'interview_answers', approval_id: 'a1' },
    { type: 'approval.resolved', approval_id: 'a1' },
    { type: 'step.started', step_id: 'draft', ts: '2026-12-07T10:00:00.000Z' },
    { type: 'step.finished', step_id: 'draft', ts: '2026-12-07T10:01:48.000Z' },
  ];
  const { c, again } = await reopened({ runEvents: async () => events }, (iv, m) => { iv.s = m.finish(m.confirm(iv.s)); });
  c.render(again);
  await tick();
  assert.equal(again.interview.s.phase, 'ready');
  assert.equal(again.interview.ui.tookMs, 108000);
});

test('#333 reopened while the draft is still being written: the writing card stays', async () => {
  const events = [
    { type: 'approval.requested', step_id: 'interview_answers', approval_id: 'a1' },
    { type: 'approval.resolved', approval_id: 'a1' },
    { type: 'step.started', step_id: 'draft' },
  ];
  const { c, again } = await reopened({ runEvents: async () => events }, (iv, m) => { iv.s = m.finish(m.confirm(iv.s)); });
  c.render(again);
  await tick();
  assert.equal(again.interview.s.phase, 'writing');
});

test('#333 reopened after the correction was rewritten while left: the new understanding to confirm', async () => {
  const events = [
    { type: 'step.finished', step_id: 'interview', output: { understanding: 'U1', questions: QUESTIONS } },
    { type: 'approval.requested', step_id: 'interview_answers', approval_id: 'a1' },
    { type: 'approval.resolved', approval_id: 'a1' },
    { type: 'step.finished', step_id: 'interview', output: { understanding: 'U2', questions: QUESTIONS } },
    { type: 'approval.requested', step_id: 'interview_answers', approval_id: 'a2' },
  ];
  const { c, again } = await reopened({ runEvents: async () => events }, (iv, m) => { iv.s = m.adjust(iv.s, 'not this'); });
  c.render(again);
  await tick();
  assert.equal(again.interview.s.phase, 'understanding');
  assert.equal(again.interview.s.understanding, 'U2');
});

test('#333 reopened after the run ended while left: the interview is gone', async () => {
  const events = [{ type: 'approval.resolved', approval_id: 'a1' }, { type: 'run.finished' }];
  const { c, again } = await reopened({ runEvents: async () => events }, (iv, m) => { iv.s = m.finish(m.confirm(iv.s)); });
  c.render(again);
  await tick();
  assert.equal(again.interview, null);
});

test('#333 reopened with new answers waiting and the edit gate waiting: they are sent, problems and chat kept', async () => {
  const calls = [];
  const api = {
    runEvents: async () => [],
    requestEdit: async (...a) => { calls.push(a); return { output: { source_text: '# y\n', reply: 'Feito.' } }; },
    applyDocRequest: async () => ({ problems: [{ line: 1, message: 'p' }] }),
  };
  const { c, again } = await reopened(api, (iv, m) => {
    iv.s = m.finish(m.confirm(iv.s));
    iv.more = { text: 'Build the answers:\n1. A', answers: '1. A' };
    iv.ui.waiting = true;
  });
  again.gate = { step_id: 'edit', approval_id: 'e1' };
  c.render(again);
  await tick(); await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], 'e1');
  assert.equal(again.problems.length, 1);
  assert.deepEqual(Array.from(again.messages, (x) => `${x.role}:${x.text}`),['user:1. A', 'agent:Feito.']);
  assert.equal(again.interview.s.phase, 'ready');
});

test('#333 the document never left: the run log is not read again', async () => {
  let reads = 0;
  const m = page({ runEvents: async () => { reads++; return []; } });
  const docs = { open: null };
  const c = m.controller({ docs, renderGate() {}, error() {} });
  const o = doc();
  docs.open = o;
  c.event(o, { type: 'step.finished', step_id: 'interview', output: { understanding: 'U1', questions: QUESTIONS } });
  o.interview.s = m.finish(m.confirm(o.interview.s));
  c.render(o);
  await tick();
  assert.equal(reads, 0);
  assert.equal(o.interview.s.phase, 'writing');
});

// "Answer more questions" from the ready card: the answers changed, the edit gate waiting (review 3)
function moreAnswers(m, c, o) {
  c.event(o, { type: 'step.finished', step_id: 'interview', output: { understanding: 'U1', questions: QUESTIONS } });
  const iv = o.interview;
  iv.s = m.answer(m.confirm(iv.s), 'a');
  iv.sent = { pain: 'a' }; // the first `write` answer sent this one
  iv.s = m.answer({ ...iv.s, index: 1 }, 'b');
  iv.after = true;
  o.gate = { step_id: 'edit', approval_id: 'e1' };
  c.click(() => ({ dataset: { docsInterviewNext: 'done' }, disabled: false }));
}

test('#333 reopened while "Answer more questions" is out: no "Draft ready" before the rewrite, then the shown document read again', async () => {
  let arrive;
  let reloads = 0;
  const events = [
    { type: 'approval.requested', step_id: 'interview_answers', approval_id: 'a1' },
    { type: 'approval.resolved', approval_id: 'a1' },
    { type: 'step.finished', step_id: 'draft' },
  ];
  const api = {
    runEvents: async () => events,
    requestEdit: () => new Promise((r) => { arrive = () => r({ output: { source_text: '# y\n', reply: 'Feito.' } }); }),
    applyDocRequest: async () => ({ problems: [] }),
  };
  const m = page(api);
  const docs = { open: null, projectId: 'p' };
  const c = m.controller({ docs, renderGate() {}, error() {}, reload: async () => { reloads++; } });
  const first = doc();
  docs.open = first;
  moreAnswers(m, c, first);
  assert.equal(first.interview.ui.sending, true);
  c.clear();
  const again = doc();
  docs.open = again;
  c.render(again);
  await tick();
  assert.notEqual(again.interview.s.phase, 'ready');
  arrive();
  await tick(); await tick(); await tick();
  assert.equal(again.interview.s.phase, 'ready');
  assert.equal(reloads, 1);
});

test('#333 "Answer more questions": the chat shows the new answers in the owner\'s words, not the writer\'s prompt', async () => {
  const api = {
    runEvents: async () => [],
    requestEdit: async () => ({ output: { source_text: '# y\n', reply: 'Feito.' } }),
    applyDocRequest: async () => ({ problems: [] }),
  };
  const m = page(api);
  const docs = { open: null, projectId: 'p' };
  const c = m.controller({ docs, renderGate() {}, error() {}, reload: async () => {} });
  const o = doc();
  docs.open = o;
  moreAnswers(m, c, o);
  await tick(); await tick();
  assert.deepEqual(Array.from(o.messages, (x) => `${x.role}:${x.text}`), ['user:Onde? Ali', 'agent:Feito.']);
});
