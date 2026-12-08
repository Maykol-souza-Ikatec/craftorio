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

// simulated as under npm test (scripts/test.js sets it), so a bare `node --test` of this file is too
process.env.CRAFTORIO_SIMULATION_ONLY = '1';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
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
// (`runsDir`: the workspace's runs folder, for the status of a run that left the live runs)
function channelsFor(ws, { project = { folder: '' }, runsDir = null } = {}) {
  const projectsDir = path.join(ws, 'projects');
  fs.mkdirSync(projectsDir, { recursive: true });
  fs.writeFileSync(path.join(projectsDir, 'p1.json'), JSON.stringify({ name: 'Project One', ...project }, null, 2));
  const started = [];
  const runs = {};
  const events = new EventEmitter();
  const ctx = {
    ws: { root: ws, projects: projectsDir, ...(runsDir ? { runs: runsDir } : {}) },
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

async function realScreen(t, { recreate = false, withRuns = false } = {}) {
  const ws = workspace(t);
  realMode(t);
  const runsDir = withRuns ? path.join(ws, 'runs') : null;
  if (runsDir) fs.mkdirSync(runsDir, { recursive: true });
  const ch = channelsFor(ws, { project: recreate ? { folder: '', localPreview: PREVIEW } : { folder: '' }, runsDir });
  const out = recreate
    ? await ch.call('mockups:recreate', { projectId: 'p1', title: 'Home' })
    : await ch.call('mockups:create-screen', { projectId: 'p1', title: 'Home', prompt: 'A landing page with a hero' });
  return { ws, runsDir, ...ch, ...out };
}

// an ended run's folder in the runs folder (summary.json), as the engine leaves it
function endedRun(runsDir, runId, { workflow = 'mockup-generate', status = 'failed', projectId = 'p1', at = '2026-11-30T12:00:00.000Z' } = {}) {
  const dir = path.join(runsDir, runId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({
    workflow, status, project_id: projectId, started_at: at, finished_at: at, duration_ms: 1, sessions: [],
  }));
}

const metaOf = (ws, slug) => JSON.parse(fs.readFileSync(path.join(load().projectDir(ws, 'p1'), 'screens', slug, 'meta.json'), 'utf8'));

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

// ---- review round 2: Try again guarded, the run's end, undrawn screens ---------------------------------

test('#192 Try again is refused while the designer is still drawing the screen', async (t) => {
  const { call, slug, started } = await realScreen(t);
  await assert.rejects(call('mockups:retry-screen', { projectId: 'p1', slug }), /The designer is still drawing this screen\./);
  assert.equal(started.length, 1);
});

test('#192 Try again is accepted once the run\'s folder says it failed (the run left the live runs)', async (t) => {
  const { call, slug, runId, runs, runsDir, started } = await realScreen(t, { withRuns: true });
  delete runs[runId];
  endedRun(runsDir, runId, { status: 'failed' });
  const listedFailed = (await listed(call, slug))?.designer?.failed === true;
  const again = await call('mockups:retry-screen', { projectId: 'p1', slug });
  assert.deepEqual([listedFailed, again?.runId ?? null, started.length], [true, 'r-192-2', 2]);
});

test('#192 a run that ends with success but no html marks the screen failed: "The run ended without a screen."', async (t) => {
  const { call, emit, slug, runId } = await realScreen(t);
  await emit({ run_id: runId, type: 'workflow.finished', status: 'success' });
  const d = (await listed(call, slug))?.designer || null;
  assert.deepEqual([d?.failed === true, d?.error ?? null, d?.runId ?? null], [true, 'The run ended without a screen.', runId]);
});

test('#192 a failed run keeps its error in the screen\'s drawing state', async (t) => {
  const { ws, emit, slug, runId } = await realScreen(t);
  await emit({ run_id: runId, type: 'workflow.finished', status: 'failed', error: 'The model refused.' });
  const d = metaOf(ws, slug).designer || {};
  assert.deepEqual([d.failed === true, d.error ?? null], [true, 'The model refused.']);
});

test('#192 the end of an old run (before a Try again) does not mark the screen the new run draws', async (t) => {
  const { call, emit, slug, runId } = await realScreen(t);
  await emit({ run_id: runId, type: 'workflow.finished', status: 'failed' });
  const again = await call('mockups:retry-screen', { projectId: 'p1', slug });
  await emit({ run_id: runId, type: 'workflow.finished', status: 'cancelled' });
  const d = (await listed(call, slug))?.designer || null;
  assert.deepEqual([d?.runId ?? null, !!d?.failed], [again.runId, false]);
});

// a minimal zip reader (as mockups-phase2-835's): the End of Central Directory, then each entry
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i -= 1) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('No End of Central Directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n += 1) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    entries.set(name, method === 8 ? zlib.inflateRawSync(raw).toString('utf8') : raw.toString('utf8'));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

// a drawn screen (Cart) and one the designer is still drawing (Home), straight in the domain
function drawnAndUndrawn(t) {
  const ws = workspace(t);
  const m = load();
  const cart = m.createScreen(ws, 'p1', { title: 'Cart', html: DESIGNED }).slug;
  const home = m.createScreen(ws, 'p1', { title: 'Home', html: null, designer: { runId: 'r-1', startedAt: '2026-11-30T12:00:00.000Z', inputs: { title: 'Home' } } }).slug;
  return { ws, m, cart, home };
}

test('#192 the .zip export leaves a screen without a version out of its index and its files', async (t) => {
  const { ws, m, cart, home } = drawnAndUndrawn(t);
  const entries = unzip(m.exportZip(ws, 'p1'));
  const index = entries.get('index.html') || '';
  const linked = (slug) => new RegExp(`screens/${slug}/`).test(index);
  const files = [...entries.keys()].filter((n) => n.startsWith(`screens/${home}/`));
  assert.deepEqual([linked(cart), linked(home), files], [true, false, []]);
});

test('#192 the export to the repository refuses a screen the designer has not drawn yet', async (t) => {
  const { ws, m, home } = drawnAndUndrawn(t);
  assert.throws(() => m.exportPlan(ws, 'p1', { slugs: [home] }), /has not drawn .*no version/);
});

test('#192 the review refuses a screen the designer has not drawn yet (domain)', async (t) => {
  const { ws, m, home } = drawnAndUndrawn(t);
  await assert.rejects(async () => m.reviewScreen(ws, 'p1', { slug: home }), /has not drawn .*no version/);
});

test('#192 mockups:review answers a client error for a screen still being drawn', async (t) => {
  const { call, slug } = await realScreen(t);
  await assert.rejects(call('mockups:review', { projectId: 'p1', slug }), (e) => {
    assert.deepEqual([e.status, /no version yet: the designer is still drawing it/.test(e.message)], [400, true]);
    return true;
  });
});

// ---- #189 mockups:kit and the project's ui-kit-map run ------------------------------------------------

const KIT_TOKENS = ':root { --color-primary: #0b5; }\n';
function kitChannels(t, { components }) {
  const ws = workspace(t);
  const runsDir = path.join(ws, 'runs');
  fs.mkdirSync(runsDir, { recursive: true });
  load().writeKit(ws, 'p1', { tokensCss: KIT_TOKENS, componentsCss: '', kit: { tokens: [{ name: '--color-primary', value: '#0b5' }], components } });
  endedRun(runsDir, 'r-map-1', { workflow: 'ui-kit-map', status: 'failed' });
  return channelsFor(ws, { runsDir });
}

test('#189 mockups:kit of a kit with components reads no runs (no mapRun)', async (t) => {
  const { call } = kitChannels(t, { components: [{ name: 'Button/primary' }] });
  const kit = await call('mockups:kit', { projectId: 'p1' });
  assert.deepEqual([!!kit, Object.prototype.hasOwnProperty.call(kit || {}, 'mapRun')], [true, false]);
});

test('#189 mockups:kit of a kit with tokens only gives the project\'s latest ui-kit-map run', async (t) => {
  const { call } = kitChannels(t, { components: [] });
  const kit = await call('mockups:kit', { projectId: 'p1' });
  assert.deepEqual([kit?.mapRun?.runId ?? null, kit?.mapRun?.status ?? null], ['r-map-1', 'failed']);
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
