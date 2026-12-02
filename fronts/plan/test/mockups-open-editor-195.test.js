// #195 mockups with a remote engine (acceptance tests, written before the code): the mockups:open-editor channel
// (packages/engine/fronts/plan/channels/mockups.js) tells "no host here" apart from "the host refused", so the
// page can fall back (the in-page editor in a browser, the desktop's own window when it shows a remote engine).
// The contract assumed:
// - a host whose openMockupEditor opens the window → { opened: true } (the desktop's in-process engine, unchanged);
// - a host whose openMockupEditor answers false → { opened: false, reason: 'refused' };
// - no host (ctx.host missing, or a host without openMockupEditor: the server, a remote engine) →
//   { opened: false, reason: 'no-host' };
// - an unknown screen is still refused (throws), whatever the host.
// The channels are reached as #194's tests do: the channel entries built from a ctx with a temp workspace and
// an isolated git config; the screen made with the domain's createScreen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const loadDomain = () => require('@craftorio/engine/fronts/plan/domains/mockups');
const loadChannels = () => require('@craftorio/engine/fronts/plan/channels/mockups');

const GIT_VARS = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];

function rm(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* best effort */ }
}

// a temp workspace with an isolated git config and one project; process.env restored after
function workspace(t) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mockups-ws-195-'));
  const cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mockups-cfg-195-'));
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
  const projects = path.join(ws, 'projects');
  fs.mkdirSync(projects, { recursive: true });
  fs.writeFileSync(path.join(projects, 'p1.json'), JSON.stringify({ name: 'Project One', folder: '' }, null, 2));
  return { root: ws, projects };
}

// a workspace with one screen; `call(channel, arg)` on the channels built with ctx.host = `host` (none when undefined)
async function withScreen(t, host) {
  const ws = workspace(t);
  const { slug } = await loadDomain().createScreen(ws.root, 'p1', { title: 'Home', html: '<main><h1>Home</h1></main>', source: { kind: 'prompt' } });
  const ctx = { ws, liveRun: () => null, ...(host !== undefined ? { host } : {}) };
  const entries = loadChannels()(ctx);
  const call = async (channel, arg) => {
    const e = entries.find((x) => x.channel === channel);
    assert.ok(e, `no channel ${channel}`);
    return e.fn(arg);
  };
  return { slug, call };
}

const answer = (out) => [out?.opened ?? null, out?.reason ?? null];

test('#195 open-editor with a host that opens the window answers opened: true and asks the host for that screen', async (t) => {
  const asked = [];
  const { slug, call } = await withScreen(t, { openMockupEditor: (a) => { asked.push(JSON.parse(JSON.stringify(a))); return true; } });
  const out = await call('mockups:open-editor', { projectId: 'p1', slug });
  assert.equal(out.opened, true);
  assert.deepEqual(asked, [{ projectId: 'p1', slug }]);
});

test('#195 open-editor with a host that refuses answers opened: false with reason "refused"', async (t) => {
  const { slug, call } = await withScreen(t, { openMockupEditor: () => false });
  assert.deepEqual(answer(await call('mockups:open-editor', { projectId: 'p1', slug })), [false, 'refused']);
});

test('#195 open-editor without a host (none, or one without openMockupEditor) answers opened: false with reason "no-host"', async (t) => {
  const none = await withScreen(t, undefined);
  const bare = await withScreen(t, { appVersion: '1.2.3', trashItem: async () => {} });
  assert.deepEqual([
    answer(await none.call('mockups:open-editor', { projectId: 'p1', slug: none.slug })),
    answer(await bare.call('mockups:open-editor', { projectId: 'p1', slug: bare.slug })),
  ], [[false, 'no-host'], [false, 'no-host']]);
});

test('#195 open-editor still refuses an unknown screen, with or without a host', async (t) => {
  const none = await withScreen(t, undefined);
  const local = await withScreen(t, { openMockupEditor: () => true });
  await assert.rejects(async () => none.call('mockups:open-editor', { projectId: 'p1', slug: 'no-such-screen' }));
  await assert.rejects(async () => local.call('mockups:open-editor', { projectId: 'p1', slug: 'no-such-screen' }));
});
