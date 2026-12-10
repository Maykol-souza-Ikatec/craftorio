// #140: the wizard's step 3 (Analysis and workflows) shows a read-only terminal following the analysis' log, each
// phase's live state (a spinner and its elapsed time while it runs; its time and cost once ended; its error when it
// failed) and no longer the three loose lines under the cost (#781's wizard-analysis-phases). Acceptance tests,
// written before the code, on the real page through project-wizard-helpers.js (renderer-app-harness.js).
//
// The contract these tests assume (the developer implements it):
// - the onboarding's state (onboarding:changed / api.onboardingStatus) gains:
//     logPath: the analysis log's absolute path (the engine's project-onboarding.js writes it);
//     jobs.<id>: { status, startedAt?: ISO, endedAt?: ISO, durationMs?: number, costUsd?, error?, reason? }
//   (startedAt on a running job; endedAt and durationMs on an ended one; error / reason on a failed one, as today).
// - step 3's phase rows stay wizard-cost's li.wizard-job, each NEW: data-job="<id>" (clone, facts, profile,
//   projectMap). A running row holds a .spinner (as today) and data-testid="wizard-job-time-<id>": the time elapsed
//   since startedAt as m:ss ("1:15"); an ended row's wizard-job-time-<id> is its durationMs as m:ss ("0:12"), its
//   .wizard-amount its cost as today ("free", "$0.74"). A failed row says its error (wizard-job-error-<id>, as today).
// - NEW data-testid="wizard-analysis-terminal": inside the wizard on step 3, after the rows (ul.wizard-jobs) in the
//   markup, shown while the analysis runs, open by default. It follows the log of the state's logPath: the element
//   carries data-log-path="<logPath>" OR some window.api call received logPath (e.g. api.termOpen(logPath, 'log'),
//   term-dock.js's follow-a-file kinds); either observable is accepted. Its content comes from the file (xterm), so
//   these tests do not read lines from the markup.
// - NEW data-testid="wizard-analysis-terminal-toggle": a button, "Hide terminal" / aria-expanded="true" while open;
//   pressed, "View terminal" / aria-expanded="false" and the terminal collapsed (gone, or a `hidden` attribute /
//   class). pt-BR: "Ocultar terminal" / "Ver terminal".
// - a failed phase keeps the terminal open (the toggle says "Hide terminal").
// - no wizard-analysis-phases / wizard-phase-git|files|oracle and none of the texts onboarding.phase_git ("Reading
//   the git history"), onboarding.phase_files ("Reading the files"), onboarding.phase_oracle ("Oracle turn") outside
//   the terminal.
// - unchanged (#725, #100): Continue is enabled while the analysis runs; a failed analysis' Continue follows #100.
// The page's clock is fixed (Date in the page's context) at FIXED, so elapsed times are literals.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const { PID, byTestId, clone, emit, press, wizardMarkup } = W;

const FIXED = Date.parse('2026-11-28T12:00:00.000Z');
const ago = (ms) => new Date(FIXED - ms).toISOString();
const LOG = '/ws/projects/p-new/onboarding/analysis-140.log';
const MAP_USD = 0.7384;
const PROFILE_ERROR = 'The Oracle turn failed: rate limit reached';

const CLONE_DONE = { status: 'done', startedAt: ago(200000), endedAt: ago(196000), durationMs: 4000 };
const FACTS_DONE = { status: 'done', startedAt: ago(196000), endedAt: ago(184000), durationMs: 12000 };
const MAP_DONE = { status: 'done', startedAt: ago(184000), endedAt: ago(89000), durationMs: 95000, costUsd: MAP_USD };
// the Oracle's turn on the profile runs (1:15 so far), the project map ended
const RUNNING = {
  projectId: PID, status: 'analyzing', cli: W.CLI_OK, logPath: LOG,
  jobs: W.jobs({ clone: CLONE_DONE, facts: FACTS_DONE, profile: { status: 'running', startedAt: ago(75000) }, projectMap: MAP_DONE }),
};
const FAILED = {
  projectId: PID, status: 'analyzed', cli: W.CLI_OK, logPath: LOG,
  jobs: W.jobs({
    clone: CLONE_DONE, facts: FACTS_DONE, projectMap: MAP_DONE,
    profile: { status: 'failed', startedAt: ago(60000), endedAt: ago(30000), durationMs: 30000, error: PROFILE_ERROR, code: 'failed', reason: PROFILE_ERROR },
  }),
};

// the page's Date fixed at FIXED (new Date() and Date.now(); Date.parse and new Date(x) as usual)
function fixClock(app) {
  vm.runInContext(`(() => {
    const Real = Date;
    class FixedDate extends Real {
      constructor(...a) { if (a.length) super(...a); else super(${FIXED}); }
      static now() { return ${FIXED}; }
    }
    globalThis.Date = FixedDate;
  })()`, app.sandbox);
}

// the wizard at step 3, Analyze with AI pressed, then the engine's `state`
async function step3(state, { lang = null } = {}) {
  const app = W.page({ start: W.CLONING, api: { analyzeOnboarding: async (id) => ({ ...clone(state), projectId: id }) } });
  fixClock(app);
  await app.boot();
  if (lang) { app.sandbox.I18n.setLanguage(lang); app.sandbox.I18n.notify?.(); }
  W.wizard(app).open();
  await app.settle(10);
  await W.toRepository(app);
  await W.typeInto(app, '#wizard-repo', W.REPO);
  await W.typeInto(app, '#wizard-name', W.NAME);
  await press(app, 'wizard-next');
  await emit(app, W.CLONING);
  await emit(app, W.READY);
  if (W.currentStep(app) !== 'analysis') await press(app, 'wizard-next');
  assert.equal(W.currentStep(app), 'analysis', 'the wizard is on the analysis step');
  await press(app, 'wizard-workflows-choice-analyze');
  await emit(app, state);
  return app;
}

const textOf = (html) => H.visibleText(String(html || '')).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
const part = (app, id) => byTestId(wizardMarkup(app), id);
function rowOf(app, id) {
  const row = H.findEl(wizardMarkup(app), (e) => e.name === 'li' && W.classesOf(e).includes('wizard-job') && e.attrs['data-job'] === id);
  assert.equal(row == null, false, `the row li.wizard-job[data-job="${id}"]`);
  return row;
}
const timeOf = (app, id) => textOf(byTestId(rowOf(app, id).outer, `wizard-job-time-${id}`)?.outer);
const amountOf = (app, id) => textOf(H.findEl(rowOf(app, id).outer, (e) => W.classesOf(e).includes('wizard-amount'))?.outer);
const terminal = (app) => part(app, 'wizard-analysis-terminal');
const toggle = (app) => part(app, 'wizard-analysis-terminal-toggle');
const collapsed = (el) => !el || 'hidden' in el.attrs || W.classesOf(el).includes('hidden');

function assertTerminalOpen(app, when) {
  const term = terminal(app);
  assert.equal(term == null, false, `${when}: data-testid="wizard-analysis-terminal" in step 3`);
  assert.equal(collapsed(term), false, `${when}: the terminal is open`);
  assert.equal(toggle(app)?.attrs['aria-expanded'], 'true', `${when}: the toggle says it is expanded`);
}

// ---- the terminal --------------------------------------------------------------------------------------

test('#140 while the analysis runs, step 3 shows the terminal under the phases, open by default', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  assertTerminalOpen(app, 'analysis running');
  const html = wizardMarkup(app);
  const rowsAt = html.indexOf('wizard-jobs');
  assert.equal(rowsAt >= 0, true, 'the phase rows (ul.wizard-jobs) show');
  assert.equal(html.indexOf('data-testid="wizard-analysis-terminal"') > rowsAt, true, 'the terminal comes after the phase rows');
});

test('#140 the terminal follows the analysis log the state names (logPath)', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  const term = terminal(app);
  assert.equal(term == null, false, 'data-testid="wizard-analysis-terminal"');
  const onElement = term.attrs['data-log-path'] === LOG;
  const asked = app.apiCalls.some(([, args]) => JSON.stringify(args ?? []).includes(LOG));
  assert.equal(onElement || asked, true, 'the terminal carries data-log-path="<logPath>" or an api call follows that path');
});

test('#140 the terminal is read-only: no input field or send button in it', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  const term = terminal(app);
  assert.equal(term == null, false, 'data-testid="wizard-analysis-terminal"');
  const inputs = H.findAll(term.outer, (e) => ['input', 'textarea'].includes(e.name) || e.attrs.contenteditable === 'true');
  assert.equal(inputs.length, 0, 'nothing to type into');
});

test('#140 the toggle collapses the terminal: "Hide terminal" then "View terminal", and opens it again', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  assert.equal(textOf(toggle(app)?.outer), 'Hide terminal');
  await press(app, 'wizard-analysis-terminal-toggle');
  assert.equal(textOf(toggle(app)?.outer), 'View terminal');
  assert.equal(toggle(app)?.attrs['aria-expanded'], 'false');
  assert.equal(collapsed(terminal(app)), true, 'the terminal is collapsed');
  await press(app, 'wizard-analysis-terminal-toggle');
  assertTerminalOpen(app, 'opened again');
  assert.equal(textOf(toggle(app)?.outer), 'Hide terminal');
});

test('#140 in pt-BR the toggle says "Ocultar terminal" then "Ver terminal"', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING, { lang: 'pt-BR' });
  assert.equal(textOf(toggle(app)?.outer), 'Ocultar terminal');
  await press(app, 'wizard-analysis-terminal-toggle');
  assert.equal(textOf(toggle(app)?.outer), 'Ver terminal');
});

// ---- the live phases -----------------------------------------------------------------------------------

test('#140 the running phase shows a spinner and the time elapsed since it started (m:ss)', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  assert.equal(W.hasSpinner(rowOf(app, 'profile').outer), true, 'a .spinner in the running row');
  assert.equal(timeOf(app, 'profile'), '1:15');
});

test('#140 an ended phase shows its time and its cost: free, or what it cost', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  assert.equal(W.hasSpinner(rowOf(app, 'facts').outer), false, 'no spinner on an ended phase');
  assert.equal(timeOf(app, 'clone'), '0:04');
  assert.equal(timeOf(app, 'facts'), '0:12');
  assert.equal(amountOf(app, 'facts'), 'free');
  assert.equal(timeOf(app, 'projectMap'), '1:35');
  assert.equal(amountOf(app, 'projectMap'), '$0.74');
});

test('#140 a failed phase says its error and the terminal stays open', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  await emit(app, FAILED);
  const row = rowOf(app, 'profile');
  assert.equal(textOf(row.outer).includes('rate limit reached'), true, textOf(row.outer));
  assertTerminalOpen(app, 'a phase failed');
  assert.equal(textOf(toggle(app)?.outer), 'Hide terminal');
});

// ---- no loose lines ------------------------------------------------------------------------------------

test('#140 the three loose lines under the cost are gone (no git / files / Oracle lines)', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  for (const id of ['wizard-analysis-phases', 'wizard-phase-git', 'wizard-phase-files', 'wizard-phase-oracle']) {
    assert.equal(part(app, id) == null, true, `no data-testid="${id}"`);
  }
  const term = terminal(app);
  const outside = textOf(term ? wizardMarkup(app).replace(term.outer, '') : wizardMarkup(app));
  for (const line of ['Reading the git history', 'Reading the files', 'Oracle turn']) {
    assert.equal(outside.includes(line), false, `no "${line}" line in step 3`);
  }
});

test('#140 in pt-BR neither "Lendo o histórico do git", "Lendo os arquivos" nor "Turno do Oracle" shows', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING, { lang: 'pt-BR' });
  const term = terminal(app);
  const outside = textOf(term ? wizardMarkup(app).replace(term.outer, '') : wizardMarkup(app));
  for (const line of ['Lendo o histórico do git', 'Lendo os arquivos', 'Turno do Oracle']) {
    assert.equal(outside.includes(line), false, `no "${line}" line in step 3`);
  }
});

// ---- review round 1: reads never redraw the step, collapsed reads nothing, the bar alone, the owner's clock ---

// the analysis asked and its profile done, the project map still running: step 3 shows the bar (no cards)
const MAP_RUNNING = {
  projectId: PID, status: 'analyzed', cli: W.CLI_OK, logPath: LOG,
  jobs: W.jobs({ clone: CLONE_DONE, facts: FACTS_DONE, profile: { status: 'done', startedAt: ago(90000), endedAt: ago(60000), durationMs: 30000, costUsd: 0.42 }, projectMap: { status: 'running', startedAt: ago(45000) } }),
};

// api.onboardingLogTail held: each call waits until answer(text) resolves every pending one
function heldTail() {
  const calls = [];
  const pending = [];
  return {
    calls,
    api: { onboardingLogTail: (...args) => { calls.push(args); return new Promise((resolve) => pending.push(resolve)); } },
    answer(text) { for (const resolve of pending.splice(0)) resolve({ text, size: text.length }); },
  };
}

async function step3With(state, api) {
  const app = W.page({ start: W.CLONING, api: { analyzeOnboarding: async (id) => ({ ...clone(state), projectId: id }), ...api } });
  fixClock(app);
  await app.boot();
  W.wizard(app).open();
  await app.settle(10);
  await W.toRepository(app);
  await W.typeInto(app, '#wizard-repo', W.REPO);
  await W.typeInto(app, '#wizard-name', W.NAME);
  await press(app, 'wizard-next');
  await emit(app, W.CLONING);
  await emit(app, W.READY);
  if (W.currentStep(app) !== 'analysis') await press(app, 'wizard-next');
  await press(app, 'wizard-workflows-choice-analyze');
  await emit(app, state);
  return app;
}
// the terminal's lines as painted in place (the node itself, not the step's last drawn markup)
const termText = (app) => textOf(app.el('#wizard-analysis-terminal')?.innerHTML);

test('#140 with only the bar on the screen (analyzed, the project map still running), the terminal shows, open', { timeout: 30000 }, async () => {
  const app = await step3With(MAP_RUNNING, heldTail().api);
  assertTerminalOpen(app, 'analyzed, project map running');
  assert.equal(terminal(app).attrs['data-log-path'], LOG);
});

test('#140 the log\'s answer fills the terminal in place: the step is not drawn again', { timeout: 30000 }, async () => {
  const tail = heldTail();
  const app = await step3With(MAP_RUNNING, tail.api);
  assert.equal(tail.calls.length > 0, true, 'the terminal asked for the log (api.onboardingLogTail)');
  assert.equal(JSON.stringify(tail.calls[0]).includes(PID), true, 'by the project id');
  const writes = W.recordWizard(app);
  tail.answer('[2026-11-28T11:59:30.000Z] ▶ City and architecture started\n');
  await app.settle(20);
  assert.equal(writes.length, 1, 'no write into #project-wizard after the log answered');
  assert.equal(termText(app).includes('City and architecture started'), true, termText(app));
});

test('#140 collapsed, the terminal reads nothing; opened, it shows the lines written meanwhile', { timeout: 30000 }, async () => {
  const tail = heldTail();
  const app = await step3With(MAP_RUNNING, tail.api);
  tail.answer('[2026-11-28T11:59:30.000Z] ▶ City and architecture started\n');
  await app.settle(10);
  await press(app, 'wizard-analysis-terminal-toggle');
  const asked = tail.calls.length;
  await emit(app, MAP_RUNNING);
  await app.settle(20);
  assert.equal(tail.calls.length, asked, 'no log read while the terminal is collapsed');
  await press(app, 'wizard-analysis-terminal-toggle');
  assert.equal(tail.calls.length > asked, true, 'opened: the log is read again');
  tail.answer('[2026-11-28T11:59:30.000Z] ▶ City and architecture started\n[2026-11-28T11:59:50.000Z]   · City and architecture: Reading src/core/c1.js\n');
  await app.settle(20);
  assert.equal(termText(app).includes('Reading src/core/c1.js'), true, termText(app));
});

test('#140 each line\'s clock is in the workspace\'s time zone (#273)', { timeout: 30000 }, async () => {
  const tail = heldTail();
  const app = await step3With(MAP_RUNNING, { ...tail.api, getSettings: async () => ({ timeZone: 'Asia/Tokyo' }) });
  tail.answer('[2026-10-05T01:14:00.000Z] ▶ Clone started\n');
  await app.settle(20);
  const text = termText(app);
  assert.equal(text.includes('Clone started'), true, text);
  assert.match(text, /10:14/, 'the 01:14Z line reads 10:14 in Tokyo');
  assert.equal(text.includes('2026-10-05T01:14'), false, 'not the raw ISO stamp');
});

// ---- unchanged -----------------------------------------------------------------------------------------

test('#140 unchanged (#725): Continue stays enabled while the analysis runs', { timeout: 30000 }, async () => {
  const app = await step3(RUNNING);
  const next = part(app, 'wizard-next');
  assert.equal(next == null, false, 'Continue is shown');
  assert.equal('disabled' in next.attrs, false, 'Continue is enabled');
  assert.equal(part(app, 'wizard-back') == null, false, 'Back (wizard-back) is shown');
});
