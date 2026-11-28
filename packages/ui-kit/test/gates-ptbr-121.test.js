// #121 acceptance tests (written before the code): gate texts that stay in English in the Português (Brasil)
// interface, where #117 did not reach:
// - the merge_blocked gate of this repository's own workflows (.craftorio/workflows/ai-development-*-hero.yaml):
//   "Branch … could not be merged into the local …" (the bundled workflows already go through `translated`);
// - the Continue line outside the gate card (gate-panel.js already passes the catalog's words): the Resume
//   dialog of a run stopped at a limit (resume-dialog.js resumeLimitNote) and the Resume of a paused run
//   (fronts/build/views/run/run.js resumePausedRun): "every agent starts fresh or warm",
//   "resumes (cache lifetime unknown)".
// Seams: the engine's own record of the gate (as run-screen-ptbr-117.test.js) and the gate card the whole page
// (agent-chat-page-harness.js) draws from it; the page's resumeLimitNote and resumePausedRun with a fake api.
// English is checked as a guard where it must stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const { loadPage, settle } = require('./agent-chat-page-harness');

const ROOT = path.join(__dirname, '..', '..', '..');
const flat = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const firstMatch = (re, text) => { const m = re.exec(text); return m === null ? '' : m[0]; };

test.afterEach(() => I18n.setLanguage('en'));

async function pageIn(lang, api = {}) {
  const page = await loadPage({ api });
  page.sandbox.__lang = lang;
  page.run('I18n.setLanguage(__lang)');
  return page;
}

// ---- the merge_blocked gate of the repository's own workflows ------------------------------------------

const FAILURE = 'error: Your local changes would be overwritten by merge FAIL-121';
const BLOCKED = { previous_step: 'merge', action_error: { message: FAILURE }, steps: { develop: { output: { branch: 'feature-121' }, visits: 1 } } };

function gateRecord(file, id, ctx) {
  const { loadWorkflow } = require('@craftorio/engine/engine/workflow');
  const { methods: gates } = require('@craftorio/engine/engine/run/gates');
  const step = loadWorkflow(path.join(ROOT, '.craftorio', 'workflows', file)).steps.find((s) => s.id === id);
  assert.equal(!!step, true, `${file} has a ${id} gate`);
  const events = [];
  const run = {
    ...gates, pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: { mode: 'local', base_branch: 'main' }, vars: {}, tests_plan: '', ...ctx },
    emitEvent: (type, payload) => events.push({ type, payload }), syncGateClock() {}, setStatus() {}, resolveApproval() {},
  };
  run.requestApproval(step).catch(() => {});
  const ev = events.find((e) => e.type === 'approval.requested');
  assert.equal(!!ev, true, 'the gate emits approval.requested');
  return JSON.parse(JSON.stringify(ev.payload));
}

// what the gate says: its message and its summary, as the engine records them
const recordText = (record) => flat([record.message, record.summary, record.brief?.headline].filter(Boolean).join(' '));

async function gateCardShown(lang, file) {
  I18n.setLanguage(lang);
  const record = gateRecord(file, 'merge_blocked', BLOCKED);
  const page = await pageIn(lang);
  const fire = (ev) => { for (const fn of page.handlers.onEvent || []) fn({ run_id: 'r1', ...ev }); };
  fire({ seq: 1, ts: '2026-11-28T12:00:00.000Z', type: 'workflow.started', workflow: 'fixture', version: '1', mock: false, inputs: { mode: 'local' }, steps: [{ id: 'merge_blocked' }] });
  fire({ seq: 2, ts: '2026-11-28T12:00:01.000Z', type: 'approval.requested', ...record });
  await settle(20);
  page.run('state.runId = "r1"; renderRunGates()');
  await settle(5);
  const gate = page.$('#run-gates [data-testid="run-gate"]');
  assert.equal(gate === null, false, 'the Run screen draws the gate');
  return String(gate.textContent ?? '').replace(/\s+/g, ' ').trim();
}

test('#121 pt-BR: the merge_blocked gate of ai-development-local-hero does not say "could not be merged", and keeps what git said', { timeout: 60000 }, async () => {
  const shown = await gateCardShown('pt-BR', 'ai-development-local-hero.yaml');
  assert.equal(firstMatch(/could not be merged/i, shown), '', shown);
  assert.equal(shown.includes('FAIL-121'), true, shown);
});

test('#121 pt-BR: the merge_blocked gate of ai-development-remote-hero does not say "could not be merged"', () => {
  I18n.setLanguage('pt-BR');
  const text = recordText(gateRecord('ai-development-remote-hero.yaml', 'merge_blocked', BLOCKED));
  assert.notEqual(text, '', 'the gate has a message');
  assert.equal(firstMatch(/could not be merged/i, text), '', text);
  assert.equal(text.includes('FAIL-121'), true, text);
});

test('#121 guard: in English the hero workflows\' merge_blocked gate says the branch could not be merged', { timeout: 60000 }, async () => {
  assert.match(await gateCardShown('en', 'ai-development-local-hero.yaml'), /could not be merged/);
  assert.match(recordText(gateRecord('ai-development-remote-hero.yaml', 'merge_blocked', BLOCKED)), /could not be merged/);
});

// ---- the Continue line of the Resume dialog (a run stopped at a limit) ----------------------------------

const WARM = [{ agent: 'developer', turn: { kind: 'warm', tokens: 40000 } }];
const UNKNOWN = [{ agent: 'developer', turn: { kind: 'resume', tokens: 40000 } }];

async function limitNote(lang, turns) {
  const page = await pageIn(lang);
  page.sandbox.__o = { limit: 'max_context', providerLimit: false, turns };
  return flat(page.run('resumeLimitNote(__o)'));
}

test('#121 pt-BR: the Resume dialog of a run stopped at a limit does not say "every agent starts fresh or warm"', { timeout: 60000 }, async () => {
  const note = await limitNote('pt-BR', WARM);
  assert.notEqual(note, '', 'the dialog has its limit note');
  assert.equal(firstMatch(/every agent starts fresh or warm|resumes warm|\bContinue:/, note), '', note);
});

test('#121 pt-BR: the Resume dialog of a run stopped at a limit does not say "resumes (cache lifetime unknown)"', { timeout: 60000 }, async () => {
  const note = await limitNote('pt-BR', UNKNOWN);
  assert.equal(firstMatch(/cache lifetime unknown|\bresumes\b/, note), '', note);
});

test('#121 guard: in English the Resume dialog\'s Continue line says every agent starts fresh or warm', { timeout: 60000 }, async () => {
  assert.match(await limitNote('en', WARM), /every agent starts fresh or warm/);
  assert.match(await limitNote('en', UNKNOWN), /cache lifetime unknown/);
});

// ---- the Continue line of a paused run's Resume (fronts/build/views/run/run.js) -------------------------

async function pausedResumeText(lang, turns) {
  const page = await pageIn(lang, { resumeOptions: async () => ({ paused: { step: 'develop', turns } }) });
  page.run('confirmDialog = (title, message) => { globalThis.__asked = String(message); return Promise.resolve(false); }');
  page.sandbox.__r = { id: 'r1', pause: { state: 'paused', step: 'develop' }, display: { agents: {} }, agentNames: {} };
  await page.run('resumePausedRun(__r)');
  await settle(5);
  return flat(page.sandbox.__asked);
}

test('#121 pt-BR: the Resume of a paused run does not say "every agent starts fresh or warm"', { timeout: 60000 }, async () => {
  const asked = await pausedResumeText('pt-BR', WARM);
  assert.notEqual(asked, '', 'Resume asks before it starts');
  assert.equal(firstMatch(/every agent starts fresh or warm|resumes warm|\bContinue:/, asked), '', asked);
});

test('#121 pt-BR: the Resume of a paused run does not say "resumes (cache lifetime unknown)"', { timeout: 60000 }, async () => {
  const asked = await pausedResumeText('pt-BR', UNKNOWN);
  assert.equal(firstMatch(/cache lifetime unknown|\bresumes\b/, asked), '', asked);
});

test('#121 guard: in English the Resume of a paused run says every agent starts fresh or warm', { timeout: 60000 }, async () => {
  assert.match(await pausedResumeText('en', WARM), /every agent starts fresh or warm/);
});
