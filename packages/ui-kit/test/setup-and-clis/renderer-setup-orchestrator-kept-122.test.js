// #122 (#97 follow-up; acceptance tests, written before the fix): with Claude Code signed out, the Setup
// (packages/ui-kit/setup.js) moved the orchestrator to Codex, the only ready AI, and saved it over the owner's choice;
// when Claude Code signed in again the orchestrator stayed Codex.
//
// Contract assumed:
// - the owner's saved choice is settings.orchestratorProvider 'claude' (saved explicitly, so this does not touch #97's
//   "nothing saved: the only ready AI is saved" case);
// - checking the CLIs with Claude Code signed out and Codex ready never saves orchestratorProvider 'codex'
//   (api.setSettings, the boundary the Setup saves through); the saved setting stays 'claude';
// - Claude Code signed in again and the CLIs checked again (the Setup's Check button, #btn-setup-check): the Claude Code
//   radio (setup-orchestrator-claude) is the checked one and the saved setting is still 'claude'.
// No orchestrator test at the shared level (packages/shared/orchestrator-models.js): it exports no function resolving the
// effective orchestrator from the saved choice and the ready CLIs today, and the fix may not add one.
// Driven on the real page (renderer-app-harness.js), as renderer-setup-orchestrator-97.test.js does.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('../renderer-app-harness');
const H = require('../page-pieces');

const READY = (id, name) => ({ id, name, path: `/usr/bin/${id}`, version: '1.0.0', connected: true, auth: true });
const MISSING = (id, name) => ({ id, name, path: null, connected: false, installCommand: `npm install -g ${id}` });
const SIGNED_OUT = (id, name) => ({ id, name, path: `/usr/bin/${id}`, version: '1.0.0', connected: false, auth: true, signInCommand: `${id} login` });
const OTHERS = [READY('gh', 'GitHub CLI'), READY('git', 'Git'), READY('gitleaks', 'gitleaks')];
const copy = (x) => JSON.parse(JSON.stringify(x));

// the Setup on its AIs step; machine.claude: what env:details reports for Claude Code (changeable between checks)
async function openSetup({ claude, settings }) {
  let saved = { setupDone: true, ...settings };
  const machine = { claude };
  const app = loadApp({
    api: {
      getSettings: async () => copy(saved),
      setSettings: async (patch) => { saved = { ...saved, ...copy(patch || {}) }; return copy(saved); },
      listWorkflows: async () => [],
      listProjects: async () => [],
      envDetails: async () => copy([machine.claude, READY('codex', 'Codex CLI'), MISSING('grok', 'Grok Build'), ...OTHERS]),
      machineProfile: async () => ({ line: '8 cores' }),
    },
  });
  await app.boot();
  app.run('confirmDialog = async () => true;');
  await app.run('window.Setup.open("agents")');
  await app.settle(20);
  assert.equal(app.run('window.Setup.isOpen()'), true, 'the Setup is open');
  return { app, machine, saved: () => saved };
}

const body = (app) => String(app.el('#setup-modal #setup-body').innerHTML || '');
const checkedOrchestrator = (app) => {
  const on = H.findAll(body(app), (e) => e.name === 'input' && e.attrs.type === 'radio' && e.attrs.name === 'orchestrator' && 'checked' in e.attrs);
  return on.map((e) => String(e.attrs.value));
};
const orchestratorSaves = (app) => app.callsTo('setSettings').map(([patch]) => patch || {}).filter((p) => 'orchestratorProvider' in p).map((p) => String(p.orchestratorProvider));

async function checkAgain(app) {
  const btn = app.el('#setup-modal #btn-setup-check');
  assert.equal(typeof btn.onclick, 'function', 'the Setup\'s Check button has its handler');
  await btn.onclick();
  await app.settle(20);
}

test('#122 Setup: Claude Code signed out with Claude saved as the orchestrator: the fallback to Codex is not saved', { timeout: 30000 }, async () => {
  const { app, saved } = await openSetup({ claude: SIGNED_OUT('claude', 'Claude Code'), settings: { orchestratorProvider: 'claude' } });
  assert.deepEqual(orchestratorSaves(app).filter((id) => id === 'codex'), [], `setSettings calls: ${JSON.stringify(app.callsTo('setSettings'))}`);
  assert.equal(saved().orchestratorProvider, 'claude', 'the saved setting stays the owner\'s choice');
});

test('#122 Setup: Claude Code signed in again after a fallback: Claude Code is the orchestrator again, still saved', { timeout: 30000 }, async () => {
  const { app, machine, saved } = await openSetup({ claude: SIGNED_OUT('claude', 'Claude Code'), settings: { orchestratorProvider: 'claude' } });
  machine.claude = READY('claude', 'Claude Code');
  await checkAgain(app);
  assert.deepEqual(checkedOrchestrator(app), ['claude'], 'the Claude Code radio is the checked one');
  assert.equal(saved().orchestratorProvider, 'claude', 'the saved setting is the owner\'s choice');
  assert.equal(String(app.run('state.settings.orchestratorProvider')), 'claude');
});

// ---- review round 1 (commit 825f2bbd): the radios while the saved choice is signed out, a fresh workspace's null,
// and Finish ------------------------------------------------------------------------------------------------------

const radioOf = (app, id) => H.findEl(body(app), (e) => e.name === 'input' && e.attrs.type === 'radio' && e.attrs.name === 'orchestrator' && e.attrs['data-testid'] === `setup-orchestrator-${id}`);

// The owner picks a radio: its change event on the radio and its holders, as the #97 test does
async function chooseRadio(app, id) {
  const target = app.el(`[data-testid="setup-orchestrator-${id}"]`);
  Object.assign(target, { tagName: 'INPUT', type: 'radio', name: 'orchestrator', value: id, checked: true });
  Object.assign(target.attrs, { type: 'radio', name: 'orchestrator', value: id, 'data-testid': `setup-orchestrator-${id}` });
  target.dataset.testid = `setup-orchestrator-${id}`;
  const ev = { type: 'change', target, currentTarget: target, stopPropagation() {}, preventDefault() {} };
  for (const node of [target, app.el('#setup-modal #setup-body'), app.el('#setup-modal')]) {
    ev.currentTarget = node;
    for (const fn of node.listeners.change || []) await fn(ev);
  }
  await app.settle(10);
}

test('#122 Setup: Claude Code saved and signed out, Codex ready: the Claude Code radio stays checked (disabled), the Codex one is clickable', { timeout: 30000 }, async () => {
  const { app } = await openSetup({ claude: SIGNED_OUT('claude', 'Claude Code'), settings: { orchestratorProvider: 'claude' } });
  const claude = radioOf(app, 'claude');
  const codex = radioOf(app, 'codex');
  assert.ok(claude && codex, 'both orchestrator radios are drawn');
  assert.deepEqual(checkedOrchestrator(app), ['claude'], 'the saved choice is the checked radio');
  assert.equal('disabled' in claude.attrs, true, 'signed-out Claude Code: its radio is disabled');
  assert.equal('disabled' in codex.attrs, false, 'ready Codex: its radio can be clicked');
});

test('#122 Setup: Claude Code saved and signed out: choosing the Codex radio saves codex (an explicit choice)', { timeout: 30000 }, async () => {
  const { app, saved } = await openSetup({ claude: SIGNED_OUT('claude', 'Claude Code'), settings: { orchestratorProvider: 'claude' } });
  assert.deepEqual(orchestratorSaves(app), [], 'nothing saved before the click');
  await chooseRadio(app, 'codex');
  assert.deepEqual(orchestratorSaves(app), ['codex'], `setSettings calls: ${JSON.stringify(app.callsTo('setSettings'))}`);
  assert.equal(saved().orchestratorProvider, 'codex');
});

test('#122 Setup: a fresh workspace (orchestratorProvider null) with only Codex ready saves codex', { timeout: 30000 }, async () => {
  const { app, saved } = await openSetup({ claude: SIGNED_OUT('claude', 'Claude Code'), settings: { orchestratorProvider: null } });
  assert.deepEqual(orchestratorSaves(app), ['codex'], `setSettings calls: ${JSON.stringify(app.callsTo('setSettings'))}`);
  assert.equal(saved().orchestratorProvider, 'codex');
  assert.deepEqual(checkedOrchestrator(app), ['codex']);
});

test('#122 Setup: Finish with Claude Code saved and signed out keeps claude saved, never the Codex fallback', { timeout: 30000 }, async () => {
  const { app, saved } = await openSetup({ claude: SIGNED_OUT('claude', 'Claude Code'), settings: { orchestratorProvider: 'claude', setupDone: false } });
  app.run('openDrawer = async () => {};');
  await app.run('window.Setup.open("first-project")');
  await app.settle(20);
  const next = app.el('#setup-modal #btn-setup-next');
  assert.equal(typeof next.onclick, 'function', 'the Setup\'s Finish button has its handler');
  await next.onclick();
  await app.settle(20);
  const finishes = app.callsTo('setSettings').map(([patch]) => patch || {}).filter((p) => p.setupDone === true);
  assert.equal(finishes.length >= 1, true, `Finish saved the setup: ${JSON.stringify(app.callsTo('setSettings'))}`);
  assert.deepEqual(finishes.map((p) => String(p.orchestratorProvider)), ['claude']);
  assert.equal(saved().orchestratorProvider, 'claude');
});
