// #194 the mockup designer's model, the service side (acceptance tests, written before the code): the Mockups
// channels (packages/engine/fronts/plan/channels/mockups.js) and the designer's chat turn
// (packages/engine/fronts/plan/domains/mockup-designer.js). The contract assumed:
// - mockups:create-screen ({ projectId, title, prompt, source, provider, model }) and mockups:recreate
//   ({ projectId, title, url, provider, model }): real mode, the mockup-generate run gets
//   inputs.designer_provider / inputs.designer_model: the ones given, else 'claude' / 'claude-fable-5-2';
//   Try again (mockups:retry-screen) keeps them;
// - the screen remembers the model it was made with: mockups:list's item has `designer_provider` and
//   `designer_model` (also after its first version arrived);
// - mockups:chat ({ ..., provider, model }): a screen's chat turn uses the model it was made with when none is
//   given; another model given is used and the session restarts fresh (designerTurn's startReason
//   'model-change'); the turn's model is the one the session records (chat/<slug>.session.json `model`);
// - designerTurn({ ..., provider, model }) runs on that provider's CLI (runTurn's provider.type codex-cli);
// - mockups:estimate ({ action, provider, model }) names the chosen model, claude-fable-5-2 by default;
// - simulated (CRAFTORIO_SIMULATION_ONLY): whatever the model, no run, no model call, $0.
// Real mode is reached as #192's tests do: CRAFTORIO_SIMULATION_ONLY removed for the test (restored after it)
// and ctx.startWorkflowRun a fake that records its calls: no real run, model or CLI is ever started. The chat
// turns run simulated (the session bookkeeping, the model recorded, no model call).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const load = () => require('@craftorio/engine/fronts/plan/domains/mockups');
const loadDesigner = () => require('@craftorio/engine/fronts/plan/domains/mockup-designer');
const loadChannels = () => require('@craftorio/engine/fronts/plan/channels/mockups');

const GIT_VARS = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];
const SIM = 'CRAFTORIO_SIMULATION_ONLY';
const FABLE = 'claude-fable-5-2';
const OPUS = 'claude-opus-5-5';
const CODEX = 'gpt-6-luna'; // the Codex CLI's model in the provider registry

function rm(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* best effort */ }
}

// a temp workspace with an isolated git config; process.env restored after
function workspace(t) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mockups-ws-194-'));
  const cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mockups-cfg-194-'));
  const cfg = path.join(cfgDir, 'config');
  fs.writeFileSync(cfg, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n');
  const saved = Object.fromEntries(GIT_VARS.map((k) => [k, process.env[k]]));
  Object.assign(process.env, {
    GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  });
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rm(ws); rm(cfgDir);
  });
  return ws;
}

// simulation on/off by hand; the variable as it was restored after the test
function simSwitch(t) {
  const before = process.env[SIM];
  t.after(() => { if (before === undefined) delete process.env[SIM]; else process.env[SIM] = before; });
  return { real: () => { delete process.env[SIM]; }, simulated: () => { process.env[SIM] = '1'; } };
}

const PREVIEW = { command: 'npm run dev', url: 'http://localhost:5173' };

function channelsFor(ws) {
  const projectsDir = path.join(ws, 'projects');
  fs.mkdirSync(projectsDir, { recursive: true });
  fs.writeFileSync(path.join(projectsDir, 'p1.json'), JSON.stringify({ name: 'Project One', folder: '', localPreview: PREVIEW }, null, 2));
  const started = [];
  const runs = {};
  const events = new EventEmitter();
  const ctx = {
    ws: { root: ws, projects: projectsDir },
    events,
    liveRun: (id) => runs[id] || null,
    startWorkflowRun: async (opts) => {
      started.push(opts);
      const runId = `r-194-${started.length}`;
      runs[runId] = { runId, wf: { metadata: { name: String(opts.file).replace(/\.ya?ml$/, '') } }, inputs: opts.inputs };
      return { runId };
    },
    host: { openMockupEditor: () => true },
  };
  const entries = loadChannels()(ctx);
  const call = async (channel, arg) => {
    const e = entries.find((x) => x.channel === channel);
    assert.ok(e, `no channel ${channel}`);
    return e.fn(arg);
  };
  const emit = async (ev) => { events.emit('run:event', ev); await new Promise((r) => setImmediate(r)); };
  return { call, started, emit, runs };
}

const DESIGNED = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Home</title></head>'
  + '<body><main data-mid="m1"><h1 data-mid="m2">Designer home 194</h1></main></body></html>\n';
const listed = async (call, slug) => (await call('mockups:list', { projectId: 'p1' })).find((s) => s.slug === slug) || null;
const pickModel = (inputs) => [inputs?.designer_provider ?? null, inputs?.designer_model ?? null];
// the model the screen's designer session records (chat/<slug>.session.json)
const sessionModel = (ws, slug) => {
  try { return JSON.parse(fs.readFileSync(path.join(load().projectDir(ws, 'p1'), 'chat', `${slug}.session.json`), 'utf8')).model ?? null; } catch { return null; }
};

// a real-mode new screen (create-screen, or recreate) with the given choice (none: the defaults)
async function realScreen(t, { recreate = false, choice = {} } = {}) {
  const ws = workspace(t);
  const sim = simSwitch(t);
  sim.real();
  const ch = channelsFor(ws);
  const out = recreate
    ? await ch.call('mockups:recreate', { projectId: 'p1', title: 'Home', ...choice })
    : await ch.call('mockups:create-screen', { projectId: 'p1', title: 'Home', prompt: 'A landing page with a hero', ...choice });
  return { ws, sim, ...ch, ...out };
}

// ---- the mockup-generate run gets the designer's provider and model -------------------------------------

test('#194 a new screen with no model chosen starts mockup-generate with claude / claude-fable-5-2', async (t) => {
  const { started } = await realScreen(t);
  assert.deepEqual([started.length, ...pickModel(started[0]?.inputs)], [1, 'claude', FABLE]);
});

test('#194 a new screen with a Codex model chosen starts mockup-generate with codex / that model', async (t) => {
  const { started } = await realScreen(t, { choice: { provider: 'codex', model: CODEX } });
  assert.deepEqual(pickModel(started[0]?.inputs), ['codex', CODEX]);
});

test('#194 a new screen with Opus chosen starts mockup-generate with claude / claude-opus-5-5', async (t) => {
  const { started } = await realScreen(t, { choice: { provider: 'claude', model: OPUS } });
  assert.deepEqual(pickModel(started[0]?.inputs), ['claude', OPUS]);
});

test('#194 a recreated screen with no model chosen starts mockup-generate with claude / claude-fable-5-2', async (t) => {
  const { started } = await realScreen(t, { recreate: true });
  assert.deepEqual([started[0]?.inputs?.mode, ...pickModel(started[0]?.inputs)], ['recreate', 'claude', FABLE]);
});

test('#194 a recreated screen with a Grok model chosen starts mockup-generate with grok / that model', async (t) => {
  const { started } = await realScreen(t, { recreate: true, choice: { provider: 'grok', model: 'grok-4.7' } });
  assert.deepEqual(pickModel(started[0]?.inputs), ['grok', 'grok-4.7']);
});

test('#194 Try again keeps the designer\'s provider and model', async (t) => {
  const { call, emit, slug, runId, started } = await realScreen(t, { choice: { provider: 'codex', model: CODEX } });
  await emit({ run_id: runId, type: 'workflow.finished', status: 'failed' });
  await call('mockups:retry-screen', { projectId: 'p1', slug });
  assert.deepEqual([started.length, ...pickModel(started[1]?.inputs)], [2, 'codex', CODEX]);
});

test('#194 the screen remembers the model it was made with, also after its first version arrived', async (t) => {
  const { call, emit, slug, runId } = await realScreen(t, { choice: { provider: 'codex', model: CODEX } });
  await emit({ run_id: runId, type: 'step.finished', step: 'design', output: { html: DESIGNED } });
  const item = await listed(call, slug);
  assert.deepEqual([item?.designer ?? null, item?.designer_provider ?? null, item?.designer_model ?? null], [null, 'codex', CODEX]);
});

// ---- the chat follows the screen's model ----------------------------------------------------------------

// a screen made (real) with `choice`, its first version arrived; then the chat turns run simulated
async function drawnScreen(t, choice) {
  const s = await realScreen(t, { choice });
  await s.emit({ run_id: s.runId, type: 'step.finished', step: 'design', output: { html: DESIGNED } });
  s.sim.simulated();
  return s;
}

test('#194 a chat turn with no model given uses the model the screen was made with (Codex)', async (t) => {
  const { ws, call, slug } = await drawnScreen(t, { provider: 'codex', model: CODEX });
  await call('mockups:chat', { projectId: 'p1', slug, message: 'Bigger title' });
  assert.equal(sessionModel(ws, slug), CODEX);
});

test('#194 a chat turn of a screen made with the default model uses claude-fable-5-2, not Sonnet', async (t) => {
  const { ws, call, slug } = await drawnScreen(t, {});
  await call('mockups:chat', { projectId: 'p1', slug, message: 'Bigger title' });
  assert.equal(sessionModel(ws, slug), FABLE);
});

test('#194 a chat turn with another model uses it and starts a fresh session (model-change)', async (t) => {
  const { ws, call, slug } = await drawnScreen(t, { provider: 'codex', model: CODEX });
  const first = await call('mockups:chat', { projectId: 'p1', slug, message: 'Bigger title' });
  const second = await call('mockups:chat', { projectId: 'p1', slug, message: 'Blue button', provider: 'claude', model: OPUS });
  assert.deepEqual([sessionModel(ws, slug), second?.startReason ?? null, second?.sessionId === first?.sessionId], [OPUS, 'model-change', false]);
});

test('#194 a chat turn with the screen\'s own model keeps the session (no restart)', async (t) => {
  const { call, slug } = await drawnScreen(t, { provider: 'codex', model: CODEX });
  await call('mockups:chat', { projectId: 'p1', slug, message: 'Bigger title' });
  const again = await call('mockups:chat', { projectId: 'p1', slug, message: 'Blue button', provider: 'codex', model: CODEX });
  assert.equal(again && 'startReason' in again ? again.startReason : 'missing', null);
});

test('#194 designerTurn runs on the chosen provider\'s CLI with the chosen model (Codex)', async (t) => {
  const ws = workspace(t);
  const { slug } = load().createScreen(ws, 'p1', { title: 'Home', html: DESIGNED });
  const seen = [];
  const runTurn = async (opts) => { seen.push(opts); return { text: 'Done.', costUsd: 0.02, usage: {}, providerSessionId: 's-194' }; };
  const payload = require('@craftorio/shared/mockup-model').buildChatMessage({ mockup: slug, version: '', message: 'Bigger title' });
  await loadDesigner().designerTurn({ workspace: ws, projectId: 'p1', slug, payload, provider: 'codex', model: CODEX, simulated: false, runTurn });
  const p = seen[0]?.provider;
  assert.deepEqual([seen.length, String(p?.type || p || ''), seen[0]?.model ?? null], [1, 'codex-cli', CODEX]);
});

test('#194 a Codex designer turn is read-only by Codex\'s own flag, without Claude\'s tool flags', async (t) => {
  const ws = workspace(t);
  // a project folder that exists: Claude would get --add-dir for it, Codex must not
  fs.mkdirSync(path.join(ws, 'projects'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'projects', 'p1.json'), JSON.stringify({ id: 'p1', name: 'P', folder: ws }));
  const { slug } = load().createScreen(ws, 'p1', { title: 'Home', html: DESIGNED });
  const seen = [];
  const runTurn = async (opts) => { seen.push(opts); return { text: 'Done.', costUsd: 0.02, usage: {}, providerSessionId: 's-194' }; };
  const payload = require('@craftorio/shared/mockup-model').buildChatMessage({ mockup: slug, version: '', message: 'Bigger title' });
  await loadDesigner().designerTurn({ workspace: ws, projectId: 'p1', slug, payload, provider: 'codex', model: CODEX, simulated: false, runTurn });
  const args = (seen[0]?.extraArgs || []).map(String);
  const at = args.indexOf('-s');
  assert.deepEqual(
    [at >= 0 ? args[at + 1] : null, args.filter((a) => ['--tools', '--allowedTools', '--add-dir'].includes(a))],
    ['read-only', []],
  );
});

test('#194 a Claude designer turn keeps its read-only tool flags', async (t) => {
  const ws = workspace(t);
  const { slug } = load().createScreen(ws, 'p1', { title: 'Home', html: DESIGNED });
  const seen = [];
  const runTurn = async (opts) => { seen.push(opts); return { text: 'Done.', costUsd: 0.02, usage: {}, providerSessionId: 's-194' }; };
  const payload = require('@craftorio/shared/mockup-model').buildChatMessage({ mockup: slug, version: '', message: 'Bigger title' });
  await loadDesigner().designerTurn({ workspace: ws, projectId: 'p1', slug, payload, provider: 'claude', model: FABLE, simulated: false, runTurn });
  const args = (seen[0]?.extraArgs || []).map(String);
  assert.deepEqual([String(seen[0]?.provider?.type), args.includes('--tools'), args.includes('-s')], ['claude-code', true, false]);
});

// ---- the estimate names the chosen model ----------------------------------------------------------------

test('#194 mockups:estimate with a Codex model and no provider prices it as the Codex CLI the model belongs to', async (t) => {
  const { call } = channelsFor(workspace(t));
  const bare = await call('mockups:estimate', { action: 'generate-screen', model: CODEX });
  const codex = await call('mockups:estimate', { action: 'generate-screen', provider: 'codex', model: CODEX });
  const opus = await call('mockups:estimate', { action: 'generate-screen', provider: 'claude', model: OPUS });
  assert.deepEqual(
    [bare?.model, `${bare?.min}-${bare?.max}`, `${bare?.min}-${bare?.max}` === `${opus?.min}-${opus?.max}`],
    [CODEX, `${codex?.min}-${codex?.max}`, false],
  );
});

test('#194 mockups:estimate of a new screen with no model names claude-fable-5-2', async (t) => {
  const { call } = channelsFor(workspace(t));
  assert.equal((await call('mockups:estimate', { action: 'generate-screen' }))?.model, FABLE);
});

test('#194 mockups:estimate with a Codex model names that model, with a price other than Fable\'s', async (t) => {
  const { call } = channelsFor(workspace(t));
  const codex = await call('mockups:estimate', { action: 'generate-screen', provider: 'codex', model: CODEX });
  const fable = await call('mockups:estimate', { action: 'generate-screen', provider: 'claude', model: FABLE });
  assert.deepEqual([codex?.model, `${codex?.min}-${codex?.max}` === `${fable?.min}-${fable?.max}`], [CODEX, false]);
});

// ---- simulation unchanged -------------------------------------------------------------------------------

test('#194 simulated, a new screen with a Codex model chosen has its version at once and starts no run', async (t) => {
  const ws = workspace(t);
  simSwitch(t).simulated();
  const { call, started } = channelsFor(ws);
  const { slug } = await call('mockups:create-screen', { projectId: 'p1', title: 'Home', prompt: 'A landing page', provider: 'codex', model: CODEX });
  assert.deepEqual([(await call('mockups:versions', { projectId: 'p1', slug })).length, started.length], [1, 0]);
});

test('#194 simulated, a recreate with Opus chosen starts no run', async (t) => {
  const ws = workspace(t);
  simSwitch(t).simulated();
  const { call, started } = channelsFor(ws);
  const out = await call('mockups:recreate', { projectId: 'p1', title: 'Home', provider: 'claude', model: OPUS });
  assert.deepEqual([out?.runId ?? null, started.length], [null, 0]);
});

test('#194 simulated, a chat turn with any model costs $0 and calls no model', async (t) => {
  const ws = workspace(t);
  simSwitch(t).simulated();
  const { call } = channelsFor(ws);
  const { slug } = await call('mockups:create-screen', { projectId: 'p1', title: 'Home', prompt: 'A landing page', provider: 'codex', model: CODEX });
  const turns = [];
  for (const choice of [{}, { provider: 'claude', model: OPUS }, { provider: 'grok', model: 'grok-4.7' }]) {
    turns.push(await call('mockups:chat', { projectId: 'p1', slug, message: 'Bigger title', ...choice }));
  }
  assert.deepEqual(turns.map((r) => [r?.costUsd, /^Simulated designer/.test(String(r?.reply))]), [[0, true], [0, true], [0, true]]);
});
