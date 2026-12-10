// #511: the kept-work dialog opened again while it is still open (the backdrop click moved focus out
// of it, then Retry was clicked again) must show one set of choices, one Details disclosure, one
// "choose another step…" link and Cancel, not one set per opening. Cancel closes it with nothing of
// an older opening left in #confirm-modal, an older opening's Enter listener no longer answers, and
// Esc closes it even when the focus left the dialog (pressed on the page's body).
const test = require('node:test');
const assert = require('node:assert/strict');
const { textOf } = require('../mini-dom');
const { loadPage, settle } = require('../agent-chat-page-harness');

const KEPT = (runId) => ({
  runId,
  stoppedAt: 'evidence',
  title: `#3: a run stopped at Evidence (${runId})`,
  message: 'Failed at Evidence. Done: Plan, Develop. Left: Evidence, Review.',
  details: ['3 commits of its own on its branch', 'Files it changed: src/widget.js'],
  choices: [
    { id: 'scratch', label: 'Start over', line: 'Start over: a new run.', primary: false, testid: 'kept-scratch' },
    { id: 'resume', label: 'Resume', line: 'Resume: goes on at Evidence.', primary: true, testid: 'kept-resume' },
  ],
});

async function openThreeTimes() {
  const page = await loadPage({ api: { resumeRun: async () => ({ runId: 'r-new' }), resumeOptions: async () => ({ steps: [], sessions: [], handoffs: [] }) } });
  page.run('window.openResumeDialog = () => {}');
  page.sandbox.__answers = {};
  for (const runId of ['r-1', 'r-2', 'r-3']) {
    page.sandbox.__kept = KEPT(runId);
    page.run(`keptWorkDialog(__kept).then((id) => { __answers['${runId}'] = id; })`);
    await settle();
    // the backdrop click of the issue: the focus leaves the dialog
    page.$('body').focus?.();
  }
  return { page, modal: page.$('#confirm-modal') };
}

const visible = (el) => !el.classList.contains('hidden') && !el.hidden;
const choiceButtons = (modal) => modal.querySelectorAll('button[data-choice]');

test('#511 kept-work dialog opened 3 times: one set of choices, one Details, one link, one Cancel', async () => {
  const { modal } = await openThreeTimes();
  assert.equal(visible(modal), true, 'the dialog is open');
  assert.deepEqual(choiceButtons(modal).map((b) => textOf(b)), ['Start over', 'Resume'], 'one Start over and one Resume');
  assert.equal(modal.querySelectorAll('details').length, 1, 'one Details disclosure');
  assert.equal(modal.querySelectorAll('[data-testid="kept-work-choose-step"]').length, 1, 'one "choose another step…" link');
  const actions = modal.querySelectorAll('.modal-actions button').filter(visible).map((b) => textOf(b));
  assert.deepEqual(actions, ['Cancel', 'Start over', 'Resume']);
  assert.ok(textOf(modal.querySelector('#confirm-title')).includes('r-3'), 'the newest question is shown');
});

test('#511 kept-work dialog opened 3 times: Cancel leaves nothing of the older openings in #confirm-modal', async () => {
  const { page, modal } = await openThreeTimes();
  page.$('#btn-confirm-no').click();
  await settle(20);
  assert.equal(visible(modal), false, 'the dialog closed');
  assert.equal(choiceButtons(modal).length, 0, 'no choice button left behind');
  assert.equal(modal.querySelectorAll('details').length, 0, 'no Details left behind');
  assert.equal(modal.querySelectorAll('[data-testid="kept-work-choose-step"]').length, 0, 'no link left behind');
  assert.equal(page.sandbox.__answers['r-3'], null, 'the shown question resolves null');
});

test('#511 kept-work dialog opened 3 times: Enter answers only the shown question, never an older run', async () => {
  const { page, modal } = await openThreeTimes();
  page.dom.keydown(modal.querySelector('#confirm-title'), 'Enter');
  await settle(20);
  assert.equal(page.sandbox.__answers['r-3'], 'resume');
  assert.notEqual(page.sandbox.__answers['r-1'], 'resume', 'the first opening does not resume r-1');
  assert.notEqual(page.sandbox.__answers['r-2'], 'resume', 'the second opening does not resume r-2');
  const resumed = page.callsTo('resumeRun').map((args) => args[0]);
  assert.deepEqual(resumed, ['r-3'], 'only the shown run is resumed');
});

test('#511 kept-work dialog: Esc closes it when the focus left the dialog', async () => {
  const { page, modal } = await openThreeTimes();
  page.dom.keydown(page.$('body'), 'Escape');
  await settle(20);
  assert.equal(visible(modal), false, 'Esc on the page closes the dialog');
  assert.equal(page.sandbox.__answers['r-3'], null);
});
