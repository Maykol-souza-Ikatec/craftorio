// #192 a new mockup has no placeholder version: in real mode (not CRAFTORIO_SIMULATION_ONLY) the screen waits
// for the designer's first version (packages/engine/fronts/plan/channels/mockups.js, ../domains/mockups.js).
// Written before the code: the channels are loaded inside each test. The contract:
// - real mode, mockups:create-screen and mockups:recreate never write MockupModel.draftScreen as a version: the
//   screen's versions (mockups:versions) are [] until the mockup-generate run's html arrives (run:event
//   step.finished with output.html), which becomes version 1;
// - while drawing, the screen's meta.json carries `designer: { runId, startedAt }` and mockups:list's item
//   exposes the same `designer`; the editor opens on it (mockups:open-editor);
// - the html arriving clears `designer` (the list item's designer is null/absent);
// - a run that fails or is cancelled (run:event workflow.finished, status 'failed' | 'cancelled') leaves
//   `designer: { runId, failed: true }` and still no version;
// - Try again: mockups:retry-screen ({ projectId, slug }) starts a new mockup-generate run with the same
//   inputs; Delete: mockups:delete-screen ({ projectId, slug }) removes the screen;
// - unchanged: simulated, create-screen writes the simulated version at once and starts no run; a turn run's
//   html on a screen that has versions adds one version.
// Real mode is reached as the analyser's real-mode tests do: CRAFTORIO_SIMULATION_ONLY is removed for the
// test and restored after it; the run starter (ctx.startWorkflowRun) is a fake that records its calls, so no
// real run, model or CLI is ever started.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const load = () => require('@craftorio/engine/fronts/plan/domains/mockups');
const loadChannels = () => require('@craftorio/engine/fronts/plan/channels/mockups');

const GIT_VARS = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];
const SIM = 'CRAFTORIO_SIMULATION_ONLY';

function rm(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* best effort */ }
}

// a temp workspace with an isolated git config (identity, main, no autocrlf); process.env restored after
function workspace(t) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mockups-ws-192-'));
  const cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mockups-cfg-192-'));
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

// real mode for this test only: the guard's variable removed, restored after (the run starter stays a fake)
function realMode(t) {
  const before = process.env[SIM];
  delete process.env[SIM];
  t.after(() => { if (before === undefined) delete process.env[SIM]; else process.env[SIM] = before; });
}

const PREVIEW = { command: 'npm run dev', url: 'http://localhost:5173' };

// the channels on a real ctx: the workspace, its projects folder, a fake run starter whose runs liveRun knows
function channelsFor(ws, { project = { folder: '' } } = {}) {
  const projectsDir = path.join(ws, 'projects');
  fs.mkdirSync(projectsDir, { recursive: true });
  fs.writeFileSync(path.join(projectsDir, 'p1.json'), JSON.stringify({ name: 'Project One', ...project }, null, 2));
  const started = [];
  const runs = {};
  const events = new EventEmitter();
  const ctx = {
    ws: { root: ws, projects: projectsDir },
    events,
    liveRun: (id) => runs[id] || null,
    startWorkflowRun: async (opts) => {
      started.push(opts);
      const runId = `r-192-${started.length}`;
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
  + '<body><main data-mid="m1"><h1 data-mid="m2">Designer home 192</h1></main></body></html>\n';
const listed = async (call, slug) => (await call('mockups:list', { projectId: 'p1' })).find((s) => s.slug === slug) || null;

async function realScreen(t, { recreate = false } = {}) {
  const ws = workspace(t);
  realMode(t);
  const ch = channelsFor(ws, { project: recreate ? { folder: '', localPreview: PREVIEW } : { folder: '' } });
  const out = recreate
    ? await ch.call('mockups:recreate', { projectId: 'p1', title: 'Home' })
    : await ch.call('mockups:create-screen', { projectId: 'p1', title: 'Home', prompt: 'A landing page with a hero' });
  return { ws, ...ch, ...out };
}

// ---- real mode: no placeholder version ----------------------------------------------------------------

test('#192 real mode, a new screen (create-screen) has no version until the designer answers', async (t) => {
  const { call, slug, started } = await realScreen(t);
  assert.deepEqual([started.length, (await call('mockups:versions', { projectId: 'p1', slug })).length], [1, 0]);
});

test('#192 real mode, a recreated screen (recreate) has no version until the designer answers', async (t) => {
  const { call, slug, started } = await realScreen(t, { recreate: true });
  assert.deepEqual([started[0]?.inputs?.mode, (await call('mockups:versions', { projectId: 'p1', slug })).length], ['recreate', 0]);
});

test('#192 real mode, the new screen is listed with designer { runId, startedAt } while it is drawn', async (t) => {
  const { call, slug, runId } = await realScreen(t);
  const d = (await listed(call, slug))?.designer || null;
  assert.deepEqual([d?.runId ?? null, Number.isNaN(Date.parse(d?.startedAt)), !!d?.failed], [runId, false, false]);
});

test('#192 real mode, the screen\'s meta.json carries designer { runId, startedAt } while it is drawn', async (t) => {
  const { ws, slug, runId } = await realScreen(t);
  const meta = JSON.parse(fs.readFileSync(path.join(load().projectDir(ws, 'p1'), 'screens', slug, 'meta.json'), 'utf8'));
  assert.deepEqual([meta.designer?.runId ?? null, Number.isNaN(Date.parse(meta.designer?.startedAt))], [runId, false]);
});

test('#192 the editor opens on a screen that is still being drawn', async (t) => {
  const { call, slug, runId } = await realScreen(t);
  const drawingRun = (await listed(call, slug))?.designer?.runId ?? null;
  assert.deepEqual([drawingRun, (await call('mockups:open-editor', { projectId: 'p1', slug })).opened], [runId, true]);
});

// ---- the designer's html arrives ----------------------------------------------------------------------

test('#192 the run\'s html becomes the screen\'s first and only version', async (t) => {
  const { call, emit, slug, runId } = await realScreen(t);
  await emit({ run_id: runId, type: 'step.finished', step: 'design', output: { html: DESIGNED } });
  const versions = await call('mockups:versions', { projectId: 'p1', slug });
  const html = await call('mockups:screen', { projectId: 'p1', slug });
  assert.deepEqual([versions.length, html.includes('Designer home 192')], [1, true]);
});

test('#192 the run\'s html clears the drawing state of the screen', async (t) => {
  const { call, emit, slug, runId } = await realScreen(t);
  const before = (await listed(call, slug))?.designer?.runId ?? null;
  await emit({ run_id: runId, type: 'step.finished', step: 'design', output: { html: DESIGNED } });
  assert.deepEqual([before, (await listed(call, slug))?.designer ?? null], [runId, null]);
});

// ---- the run fails or is stopped ----------------------------------------------------------------------

for (const status of ['failed', 'cancelled']) {
  test(`#192 a ${status} designer run leaves the screen marked failed, with its run and no version`, async (t) => {
    const { call, emit, slug, runId } = await realScreen(t);
    await emit({ run_id: runId, type: 'workflow.finished', status, error: 'boom' });
    const d = (await listed(call, slug))?.designer || null;
    const versions = await call('mockups:versions', { projectId: 'p1', slug });
    assert.deepEqual([d?.failed === true, d?.runId ?? null, versions.length], [true, runId, 0]);
  });
}

test('#192 Try again (mockups:retry-screen) starts a new designer run with the same inputs', async (t) => {
  const { call, emit, slug, runId, started } = await realScreen(t);
  await emit({ run_id: runId, type: 'workflow.finished', status: 'failed' });
  await call('mockups:retry-screen', { projectId: 'p1', slug });
  const pick = (i) => [i?.mockup_slug, i?.mode, i?.prompt, i?.title];
  assert.deepEqual([started.length, pick(started[1]?.inputs)], [2, pick(started[0]?.inputs)]);
});

test('#192 after Try again the screen is drawn again by the new run, no longer failed', async (t) => {
  const { call, emit, slug, runId } = await realScreen(t);
  await emit({ run_id: runId, type: 'workflow.finished', status: 'failed' });
  const again = await call('mockups:retry-screen', { projectId: 'p1', slug });
  const d = (await listed(call, slug))?.designer || null;
  assert.deepEqual([d?.runId ?? null, !!d?.failed, d?.runId !== runId], [again?.runId ?? 'r-192-2', false, true]);
});

test('#192 Delete (mockups:delete-screen) removes a failed screen', async (t) => {
  const { call, emit, slug, runId } = await realScreen(t);
  await emit({ run_id: runId, type: 'workflow.finished', status: 'failed' });
  await call('mockups:delete-screen', { projectId: 'p1', slug });
  assert.equal(await listed(call, slug), null);
});

// ---- unchanged ----------------------------------------------------------------------------------------

test('#192 unchanged: simulated, a new screen has its version at once, no run and no drawing state', async (t) => {
  const ws = workspace(t);
  const { call, started } = channelsFor(ws);
  const { slug } = await call('mockups:create-screen', { projectId: 'p1', title: 'Home', prompt: 'A landing page' });
  const versions = await call('mockups:versions', { projectId: 'p1', slug });
  assert.deepEqual([versions.length, started.length, (await listed(call, slug))?.designer ?? null], [1, 0, null]);
});

test('#192 unchanged: a turn run\'s html on a screen with versions adds one version', async (t) => {
  const ws = workspace(t);
  const { call, emit, runs } = channelsFor(ws);
  const { slug } = await call('mockups:create-screen', { projectId: 'p1', title: 'Home', prompt: 'A landing page' });
  // a designer run of the existing screen (mode edit), as a turn's run is known to the engine
  runs['r-turn'] = { runId: 'r-turn', wf: { metadata: { name: 'mockup-generate' } }, inputs: { project_id: 'p1', mockup_slug: slug, mode: 'edit', message: 'Bigger title' } };
  await emit({ run_id: 'r-turn', type: 'step.finished', step: 'design', output: { html: DESIGNED } });
  const versions = await call('mockups:versions', { projectId: 'p1', slug });
  const html = await call('mockups:screen', { projectId: 'p1', slug });
  assert.deepEqual([versions.length, html.includes('Designer home 192')], [2, true]);
});
