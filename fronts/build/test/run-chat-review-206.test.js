// #206 (review): what the in-place update of the run chat must keep from the old whole redraw. Through the whole
// page (agent-chat-page-harness.js, the real mini DOM), as run-chat-no-flicker-206.test.js: events through
// api.runEvents then api.onEvent, requestAnimationFrame a queue the test flushes.
// - the PR card (#811) after "Ask for a fix": the card the `pr.fix` event updates shows its boxes unchecked and the
//   note empty (the draft was sent); a read that reorders the requests leaves checked only the drafted request;
// - scroll (stick to bottom): a burst that ends with workflow.finished in one frame still follows the last message,
//   a lone workflow.finished does not scroll (as when every event drew at once);
// - avatars: an agent's colour changed in its workflow shows on its robot in the next run opened.
// Only primitives go to assert (never a DOM node).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const I18n = require('@craftorio/shared/i18n.js');

const RUN = '20261201-130000-rvw00206';
const T0 = Date.parse('2026-12-01T13:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const NOW = T0 + 600 * 1000;

function installFrames(win) {
  let next = 0;
  const queue = new Map();
  win.requestAnimationFrame = (fn) => { next += 1; queue.set(next, fn); return next; };
  win.cancelAnimationFrame = (id) => { queue.delete(id); };
  return {
    frame() { const due = [...queue.values()]; queue.clear(); for (const fn of due) fn(NOW); },
    flush() { for (let i = 0; i < 10 && queue.size; i++) this.frame(); },
  };
}

let seq = 0;
const evOf = (runId) => (o) => ({ seq: ++seq, run_id: runId, ...o });
const started = (ev) => ev({ type: 'workflow.started', ts: at(0), workflow: 'feature', file: 'feature.yaml', inputs: { task: 'Review fixes' }, mock: true });

// the page with a run chat open on `runId`; runs: { [runId]: events }
async function openPage(runs, api = {}) {
  I18n.setLanguage('en');
  const page = await loadPage({ api: { runEvents: async (id) => runs[id] || [], listRuns: async () => ({ runs: [] }), ...api } });
  page.run(`Date.now = () => ${NOW}`);
  const frames = installFrames(page.sandbox);
  const open = async (runId) => {
    page.sandbox.openRunChat({ runId, workflow: 'feature', running: true });
    await settle(20);
    frames.flush();
  };
  const emit = async (runId, o, { flush = true } = {}) => {
    for (const fn of page.handlers.onEvent || []) fn({ run_id: runId, seq: ++seq, ...o });
    await settle(2);
    if (flush) frames.flush();
  };
  return { page, frames, open, emit, box: () => page.$('#rc-messages') };
}
test.afterEach(() => I18n.setLanguage('en'));

// ---------------------------------------------------------------- the PR card (#811)
const URL = 'https://github.com/acme/app/pull/42';
const T1 = { id: 't1', kind: 'comment', author: 'alice', file: 'src/list.js', line: 12, url: `${URL}#discussion_r5001`, body: 'Rename this.', trusted: true };
const C1 = { id: 'c1', kind: 'ci_failed', author: null, file: null, line: null, url: 'https://github.com/acme/app/actions/runs/1/job/2', body: 'lint', trusted: true };
const monitor = (s, requests, extra = {}) => ({
  type: 'pr.monitor', step_id: 'pr_monitor', ts: at(s), url: URL, number: 42, state: 'failing', checked_at: at(s), head: 'h1',
  ci: { status: 'failed', failed: ['lint'] }, review: { status: 'changes_requested', by: ['alice'] }, conflicts: { status: 'none' },
  comments: { unanswered: 1 }, result: { ready: false, blockers: ['CI failed (lint)', 'changes requested by alice'] },
  merge_options: { merge: false, bypass: false, close: true, blockers: ['ci_failed', 'changes_requested'], ignores: [] },
  requests, ...extra,
});
const card = (box) => box.querySelector('.rc-pr');
const boxFor = (box, id) => card(box)?.querySelector(`input[data-pr-request="${id}"]`) || null;

test('#206 review: after "Ask for a fix" the card the pr.fix event updates shows its requests unchecked and the note empty', async () => {
  const ev = evOf(RUN);
  const { page, open, emit, box } = await openPage(
    { [RUN]: [started(ev), ev(monitor(1, [T1, C1]))] },
    { askRunPrFix: async () => ({ queued: true }) },
  );
  await open(RUN);
  assert.ok(card(box()), 'the PR card is in the run chat');
  boxFor(box(), 't1').click();
  const note = card(box()).querySelector('textarea.pr-fix-note');
  note.value = 'Also rename the test.';
  note.dispatchEvent(new page.sandbox.InputEvent('input', { bubbles: true }));
  const ask = card(box()).querySelector('[data-testid="pr-ask-fix"]');
  assert.equal(ask?.disabled, false, 'Ask for a fix is enabled by the draft');
  ask.click();
  await settle(10);
  assert.equal(page.callsTo('askRunPrFix').length, 1, 'the fix was asked');
  await emit(RUN, { type: 'pr.fix', step_id: 'pr_monitor', ts: at(30), url: URL, round: 1, status: 'requested', ids: ['t1'] });
  await emit(RUN, { type: 'pr.fix', step_id: 'pr_monitor', ts: at(60), url: URL, round: 1, status: 'fixed', ids: ['t1'], commit: 'abc1234' });
  const checked = [...card(box()).querySelectorAll('input[data-pr-request]')].filter((b) => b.checked).map((b) => b.dataset.prRequest);
  assert.deepEqual(checked, [], 'no request is left checked after the fix was asked');
  assert.equal(card(box()).querySelector('textarea.pr-fix-note')?.value, '', 'the note is empty again');
});

test('#206 review: a read that reorders the requests leaves checked only the request in the draft', async () => {
  const ev = evOf(RUN);
  const { open, emit, box } = await openPage({ [RUN]: [started(ev), ev(monitor(1, [T1, C1]))] });
  await open(RUN);
  boxFor(box(), 't1').click();
  assert.equal(boxFor(box(), 't1')?.checked, true);
  // a new read: the same requests in another order (CI first), the card changes
  await emit(RUN, monitor(40, [C1, T1], { head: 'h2' }));
  assert.equal(boxFor(box(), 'c1')?.checked, false, 'the request outside the draft is not checked');
  assert.equal(boxFor(box(), 't1')?.checked, true, 'the drafted request stays checked');
});

// ---------------------------------------------------------------- scroll
// the scroller at the bottom: 1000 high, 400 visible, scrolled to 600 (the mini DOM has no layout)
function atBottom(page) {
  const s = page.$('#rc-scroll');
  s.scrollHeight = 1000;
  s.clientHeight = 400;
  s.scrollTop = 600;
  return s;
}
const transition = (s, from, to) => ({ type: 'step.transition', ts: at(s), from, to, when: 'true' });

test('#206 review: following the last message, a burst that ends with workflow.finished in one frame still scrolls to the end', async () => {
  const ev = evOf(RUN);
  const { page, frames, open, emit } = await openPage({ [RUN]: [started(ev)] });
  await open(RUN);
  const s = atBottom(page);
  await emit(RUN, transition(10, 'plan', 'develop'), { flush: false });
  await emit(RUN, { type: 'workflow.finished', ts: at(11), status: 'succeeded' }, { flush: false });
  frames.frame();
  assert.equal(s.scrollTop, 1000, 'the chat follows the last message of the frame');
});

test('#206 review: a lone workflow.finished in its frame does not scroll the chat', async () => {
  const ev = evOf(RUN);
  const { page, open, emit } = await openPage({ [RUN]: [started(ev), ev(transition(1, 'plan', 'develop'))] });
  await open(RUN);
  const s = atBottom(page);
  await emit(RUN, { type: 'workflow.finished', ts: at(20), status: 'succeeded' });
  assert.equal(s.scrollTop, 600, 'the scroll stays where it was');
});

// ---------------------------------------------------------------- avatars
test('#206 review: an agent\'s colour changed in its workflow paints its robot in the next run opened', async () => {
  const OTHER = '20261201-140000-rvw00207';
  const developer = (ev) => [
    ev({ type: 'session.opened', ts: at(5), session_id: 's1', session: { agent: 'developer', provider: 'mock', model: 'claude-opus-5-5' } }),
    ev({ type: 'step.started', ts: at(5), step_id: 'develop', agent: 'developer' }),
    ev({ type: 'session.message_sent', ts: at(6), session_id: 's1', turn: 1, step_id: 'develop' }),
    ev({ type: 'session.message_received', ts: at(60), session_id: 's1', turn: 1, step_id: 'develop', text: 'Done.', cost_usd: 0.1, duration_ms: 54000 }),
  ];
  const a = evOf(RUN);
  const b = evOf(OTHER);
  const { page, open, box } = await openPage({ [RUN]: [started(a), ...developer(a)], [OTHER]: [started(b), ...developer(b)] });
  const robotHtml = () => box().querySelector('.rc-m-agent .rc-who .duo-robot')?.innerHTML || '';
  await open(RUN);
  assert.ok(robotHtml().length > 0, 'the developer\'s turn has its robot');
  assert.equal(/#123456/i.test(robotHtml()), false, 'not yet in the new colour');
  page.run("state.workflows = [{ file: 'feature.yaml', name: 'feature', agents: { developer: { color: '#123456' } } }]");
  await open(OTHER);
  assert.equal(/#123456/i.test(robotHtml()), true, 'the robot is painted in the colour the workflow now gives the agent');
});
