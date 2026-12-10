// #413 (acceptance tests, written before the code): Settings › Agents & CLIs (packages/ui-kit/views/settings/settings-clis.js)
// - the SAVED orchestrator (settings.orchestratorProvider, Claude Code when none) not signed in / not installed:
//   its row in #set-orchestrator shows a visible warning (data-testid="settings-orchestrator-warning", "Real runs
//   will not start until you sign in" / an install text) with an action button carrying the rows' convention
//   data-cli-action="login"|"install" data-cli-id="<id>" ("Sign in to Claude Code" / Install);
//   a ready saved orchestrator, or a not-ready CLI that is not the saved one, shows no such warning;
// - a not-installed CLI's radio is disabled with its reason as visible text (data-testid="settings-orchestrator-<id>-reason");
// - rendering saves nothing (no api.setSettings), the saved radio stays checked.
// Harness: renderer-app-harness.js (the real page in a vm with a fake DOM), as renderer-settings-clis-orchestrator-97.test.js;
// env:details tools: { id, name, path, version, connected, auth, signInCommand, installCommand } (SetupModel.statusBadge:
// no path → missing, path && !connected → signed-out).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('../renderer-app-harness');
const H = require('../page-pieces');
const clone = (x) => JSON.parse(JSON.stringify(x));

const existing = (app, id) => app.created.find((e) => e.id === id) || app.elements.get(`#${id}`) || null;

const READY = (id, name) => ({ id, name, path: `C:/bin/${id}.exe`, version: '1.0.0', connected: true, auth: true });
const SIGNED_OUT = (id, name) => ({ id, name, path: `C:/bin/${id}.exe`, version: '1.0.0', connected: false, auth: true, signInCommand: `${id} login` });
const MISSING = (id, name) => ({ id, name, path: null, version: null, connected: false, auth: true, installCommand: `npm install -g ${id}`, signInCommand: `${id} login` });
const GIT = READY('git', 'Git');

async function openClis(tools, settings = {}, lang = null) {
  const app = loadApp({
    api: {
      platform: 'browser',
      getSettings: async () => ({ setupDone: true, ...settings }),
      envDetails: async () => clone(tools),
      cliSetupStart: async (data) => ({ jobId: 'job-1', id: data?.id, action: data?.action, status: 'running', output: '' }),
    },
  });
  await app.boot();
  app.run('confirmDialog = async () => true;');
  await app.sandbox.Settings.open('agents');
  await app.settle(20);
  if (lang) {
    app.sandbox.__lang = lang;
    app.run('I18n.setLanguage(__lang); window.SettingsClis.refresh();');
    await app.settle(5);
  }
  return app;
}

const orchestratorBox = (app) => {
  const el = existing(app, 'set-orchestrator');
  assert.ok(el, 'the #set-orchestrator box is drawn');
  return String(el.innerHTML || '');
};

const warnings = (html) => H.findAll(html, (e) => e.attrs['data-testid'] === 'settings-orchestrator-warning');
const radioOf = (html, id) => H.findEl(html, (e) => e.name === 'input' && e.attrs.type === 'radio' && e.attrs.name === 'orchestrator' && e.attrs.value === id) || null;

// the orchestrator row the element sits in: its nearest ancestor holding an orchestrator radio (null when none)
function rowRadioOf(el) {
  for (let p = el.parent; p; p = p.parent) {
    if (p.name === 'form') return null;
    const radios = H.findAll(p.outer, (e) => e.name === 'input' && e.attrs.name === 'orchestrator');
    if (radios.length === 1) return radios[0].attrs.value;
    if (radios.length > 1) return null;
  }
  return null;
}

const actionOf = (warning) => H.findEl(warning.outer, (e) => e.name === 'button' && 'data-cli-action' in e.attrs) || null;

test('#413 saved Claude Code signed out: a warning in its orchestrator row, "Real runs will not start", a Sign in to Claude Code action', async () => {
  const app = await openClis([SIGNED_OUT('claude', 'Claude Code'), READY('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'claude' });
  const html = orchestratorBox(app);
  const found = warnings(html);
  assert.equal(found.length, 1, 'one warning in #set-orchestrator');
  assert.equal(rowRadioOf(found[0]), 'claude', 'the warning sits in Claude Code\'s row');
  assert.match(H.visibleText(found[0].outer), /Real runs will not start/);
  const btn = actionOf(found[0]);
  assert.equal(btn === null, false, 'an action button in the warning');
  assert.equal(btn.attrs['data-cli-action'], 'login');
  assert.equal(btn.attrs['data-cli-id'], 'claude');
  const label = H.visibleText(btn.outer);
  assert.match(label, /Sign in/);
  assert.match(label, /Claude Code/);
});

test('#413 no saved orchestrator (Claude Code by default) signed out: the same warning with the login action', async () => {
  const app = await openClis([SIGNED_OUT('claude', 'Claude Code'), READY('codex', 'Codex CLI'), GIT]);
  const found = warnings(orchestratorBox(app));
  assert.equal(found.length, 1, 'one warning');
  assert.equal(rowRadioOf(found[0]), 'claude');
  assert.match(H.visibleText(found[0].outer), /Real runs will not start/);
  const btn = actionOf(found[0]);
  assert.equal(btn === null, false, 'an action button in the warning');
  assert.equal(btn.attrs['data-cli-action'], 'login');
  assert.equal(btn.attrs['data-cli-id'], 'claude');
});

test('#413 saved Codex not installed: a warning in its row with an install action for codex', async () => {
  const app = await openClis([READY('claude', 'Claude Code'), MISSING('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'codex' });
  const found = warnings(orchestratorBox(app));
  assert.equal(found.length, 1, 'one warning');
  assert.equal(rowRadioOf(found[0]), 'codex');
  assert.notEqual(H.visibleText(found[0].outer), '', 'the warning has visible text');
  const btn = actionOf(found[0]);
  assert.equal(btn === null, false, 'an action button in the warning');
  assert.equal(btn.attrs['data-cli-action'], 'install');
  assert.equal(btn.attrs['data-cli-id'], 'codex');
});

test('#413 saved Claude Code ready: no warning', async () => {
  const app = await openClis([READY('claude', 'Claude Code'), READY('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'claude' });
  assert.equal(warnings(orchestratorBox(app)).length, 0);
});

test('#413 Codex signed out but the saved Claude Code ready: no warning', async () => {
  const app = await openClis([READY('claude', 'Claude Code'), SIGNED_OUT('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'claude' });
  assert.equal(warnings(orchestratorBox(app)).length, 0);
});

test('#413 Codex not installed: its radio is disabled and its reason is visible text (settings-orchestrator-codex-reason)', async () => {
  const app = await openClis([READY('claude', 'Claude Code'), MISSING('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'claude' });
  const html = orchestratorBox(app);
  const radio = radioOf(html, 'codex');
  assert.equal(radio === null, false, 'the Codex radio is drawn');
  assert.equal('disabled' in radio.attrs, true, 'the Codex radio is disabled');
  const reasons = H.findAll(html, (e) => e.attrs['data-testid'] === 'settings-orchestrator-codex-reason');
  assert.equal(reasons.length, 1, 'one reason element');
  assert.notEqual(H.visibleText(reasons[0].outer), '', 'the reason is visible text');
});

test('#413 rendering with a signed-out saved orchestrator saves nothing and keeps it checked', async () => {
  const app = await openClis([SIGNED_OUT('claude', 'Claude Code'), READY('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'claude' });
  app.run('window.SettingsClis.refresh();');
  await app.settle(5);
  assert.equal(app.callsTo('setSettings').length, 0, 'no api.setSettings');
  const html = orchestratorBox(app);
  assert.equal('checked' in radioOf(html, 'claude').attrs, true, 'Claude Code stays checked');
  assert.equal('checked' in radioOf(html, 'codex').attrs, false, 'Codex is not checked');
});

// clicks a parsed element as renderer-settings-clis-740.test.js does: a fake element carrying its attributes, the
// click going up through the elements whose markup holds it (here #set-orchestrator), then the open screen
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
let clicks = 0;
async function clickRendered(app, el) {
  const sel = `[data-test-click-413-${(clicks += 1)}]`;
  const target = app.el(sel);
  for (const [k, v] of Object.entries(el.attrs)) {
    if (k.startsWith('data-')) target.dataset[camel(k.slice(5))] = v;
    else if (k === 'class') target.className = v;
    else if (k !== 'id') target.attrs[k] = v;
  }
  target.tagName = el.name.toUpperCase();
  target.textContent = H.visibleText(el.inner);
  const holders = [];
  for (const [key, fake] of app.elements) {
    if (key === sel) continue;
    if (String(fake.innerHTML || '').includes(el.outer)) holders.push(key);
  }
  const def = app.defs.get(app.state().view);
  await app.click(sel, { within: [...holders, `#view-${def?.section || app.state().view}`] });
  await app.settle(10);
}

test('#413 clicking the warning\'s Sign in action starts Claude Code\'s sign-in on the engine', async () => {
  const app = await openClis([SIGNED_OUT('claude', 'Claude Code'), READY('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'claude' });
  const found = warnings(orchestratorBox(app));
  assert.equal(found.length, 1, 'one warning');
  const btn = actionOf(found[0]);
  assert.equal(btn === null, false, 'an action button in the warning');
  await clickRendered(app, btn);
  assert.deepEqual(app.callsTo('cliSetupStart').map(([arg]) => clone(arg ?? null)), [{ id: 'claude', action: 'login' }]);
});

test('#413 clicking the warning\'s Install action starts Codex\'s install on the engine', async () => {
  const app = await openClis([READY('claude', 'Claude Code'), MISSING('codex', 'Codex CLI'), GIT], { orchestratorProvider: 'codex' });
  const found = warnings(orchestratorBox(app));
  assert.equal(found.length, 1, 'one warning');
  await clickRendered(app, actionOf(found[0]));
  assert.deepEqual(app.callsTo('cliSetupStart').map(([arg]) => clone(arg ?? null)), [{ id: 'codex', action: 'install' }]);
});

test('#413 pt-BR: the warning is translated (non-empty, not the English text)', async () => {
  const tools = [SIGNED_OUT('claude', 'Claude Code'), READY('codex', 'Codex CLI'), GIT];
  const en = warnings(orchestratorBox(await openClis(tools, { orchestratorProvider: 'claude' })));
  const pt = warnings(orchestratorBox(await openClis(tools, { orchestratorProvider: 'claude' }, 'pt-BR')));
  assert.equal(en.length, 1, 'the English warning');
  assert.equal(pt.length, 1, 'the pt-BR warning');
  const ptText = H.visibleText(pt[0].outer);
  assert.notEqual(ptText, '');
  assert.notEqual(ptText, H.visibleText(en[0].outer));
  assert.doesNotMatch(ptText, /Real runs will not start/);
});
