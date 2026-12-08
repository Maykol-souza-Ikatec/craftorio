// #345 mockups:build-kit reports the moments of the kit build (packages/engine/fronts/plan/channels/mockups.js),
// written before the code, simulated (CRAFTORIO_SIMULATION_ONLY: no ui-kit-map run, no model call). The
// contract this file sets (the Mockups editor's building state reads it, renderer-mockups-kit-345.test.js):
// - while it builds, the channel pushes ctx.events.emit('mockups:kit-progress', { projectId, moment, startedAt }),
//   moment 'reading-code' (Lendo o código) → 'components' (Montando os componentes) → 'checks' (Verificando lint
//   e axe), in that order, every event of one build with the same startedAt (the build's start, ISO), so the
//   screen shows the elapsed time;
// - the event is declared in the channel list ({ event: 'mockups:kit-progress', method: 'onMockupKitProgress' },
//   window.api.onMockupKitProgress) and relayed to every window (manifest PUSHED_EVENTS);
// - only real data: the kit's checks (kit.json `checks`) say what was found, e.g. storybook.available false for a
//   project without Storybook.
const test = require('node:test');
const assert = require('node:assert/strict');

// simulated as under npm test (scripts/test.js sets it), so a bare `node --test` of this file is too
process.env.CRAFTORIO_SIMULATION_ONLY = '1';
const fs = require('fs');
const os = require('os');
const path = require('path');

const loadChannels = () => require('@craftorio/engine/fronts/plan/channels/mockups');

const GIT_VARS = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];
const rm = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* best effort */ } };
function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => rm(dir));
  return dir;
}
// a temp workspace with an isolated git config; process.env restored after
function workspace(t) {
  const ws = tmp(t, 'mockups-ws-345-');
  const cfg = path.join(tmp(t, 'mockups-cfg-345-'), 'config');
  fs.writeFileSync(cfg, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n');
  const saved = Object.fromEntries(GIT_VARS.map((k) => [k, process.env[k]]));
  Object.assign(process.env, {
    GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  });
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  return ws;
}

// the channels on a workspace with project p1 (a folder with one stylesheet, no Storybook); `emitted` records
// every event the channels push
const DEFAULT_CSS = ':root {\n  --amber: #f5b041;\n  --space-1: 16px;\n}\n.btn { background: var(--amber); }\n';
function channels(t, css = DEFAULT_CSS) {
  const ws = workspace(t);
  const folder = tmp(t, 'mockups-project-345-');
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'src', 'ui.css'), css);
  const projectsDir = tmp(t, 'mockups-projects-345-');
  fs.writeFileSync(path.join(projectsDir, 'p1.json'), JSON.stringify({ name: 'P1', folder }));
  const emitted = [];
  const events = { on() {}, off() {}, emit: (name, payload) => { emitted.push([name, JSON.parse(JSON.stringify(payload ?? null))]); return true; } };
  const list = loadChannels()({ ws: { root: ws, projects: projectsDir }, events, startWorkflowRun: async () => { throw new Error('no run in simulation'); } });
  const fn = (channel) => list.find((c) => c.channel === channel).fn;
  return { ws, list, emitted, fn };
}
const progress = (emitted) => emitted.filter(([name]) => name === 'mockups:kit-progress').map(([, p]) => p);

test('#345 build-kit reports its moments in order: reading the code, assembling the components, checking lint and axe', async (t) => {
  const { emitted, fn } = channels(t);
  await fn('mockups:build-kit')({ projectId: 'p1' });
  const moments = progress(emitted).filter((p) => p?.projectId === 'p1').map((p) => p.moment).filter((m, i, a) => m !== a[i - 1]);
  assert.deepEqual(moments, ['reading-code', 'components', 'checks'], JSON.stringify(emitted));
});

test('#345 every moment of one kit build carries the build\'s start, so the screen shows the elapsed time', async (t) => {
  const { emitted, fn } = channels(t);
  const before = Date.now();
  await fn('mockups:build-kit')({ projectId: 'p1' });
  const starts = [...new Set(progress(emitted).map((p) => p?.startedAt))];
  const at = Date.parse(starts[0]);
  assert.deepEqual([progress(emitted).length >= 3, starts.length, Number.isFinite(at) && at >= before - 1000 && at <= Date.now()], [true, 1, true], JSON.stringify(starts));
});

test('#345 the kit-progress event is declared for window.api and relayed to every window', () => {
  const { PUSHED_EVENTS } = require('@craftorio/engine/service/manifest');
  const list = loadChannels()({ ws: null, events: null });
  const declared = list.filter((c) => c.event === 'mockups:kit-progress').map((c) => c.method);
  assert.deepEqual([declared, PUSHED_EVENTS.includes('mockups:kit-progress')], [['onMockupKitProgress'], true]);
});

test('#345 the built kit records what its checks found: no Storybook in a project without one', async (t) => {
  const { ws, fn } = channels(t);
  await fn('mockups:build-kit')({ projectId: 'p1' });
  const kit = JSON.parse(fs.readFileSync(path.join(ws, 'mockups', 'p1', 'kit', 'kit.json'), 'utf8'));
  assert.deepEqual(kit.checks?.storybook?.available, false, JSON.stringify(kit.checks));
});

// review of round 2: the kit's lint reads the kit's own token sheet; a composite token and a token a theme
// redeclares are the project's design, never lint problems of the kit (lint unreported or 0, never > 0)
test('#345 the built kit reports no lint problems for its own tokens: a composite shadow and a token a theme redeclares', async (t) => {
  const css = ':root {\n  --bg: #ffffff;\n  --shadow: 0 4px 6px rgba(0,0,0,.1);\n}\n.dark {\n  --bg: #111111;\n}\n.card { background: var(--bg); box-shadow: var(--shadow); }\n';
  const { ws, fn } = channels(t, css);
  await fn('mockups:build-kit')({ projectId: 'p1' });
  const kit = JSON.parse(fs.readFileSync(path.join(ws, 'mockups', 'p1', 'kit', 'kit.json'), 'utf8'));
  const problems = kit.checks?.lint?.problems;
  assert.equal(problems === undefined || problems === null || problems === 0, true, JSON.stringify(kit.checks));
});
