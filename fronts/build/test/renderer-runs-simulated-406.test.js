// #406: in Simulation mode, Workflows › Runs and Artifacts list simulated runs by default (their
// "Show simulated" box ticked, the first read asks for them); with Simulation mode off nothing
// changes (they stay hidden). When the box is unticked and simulated runs are hidden, Runs shows a
// visible line with the count and a Show action (data-testid="runsboard-sim-hidden"), not only a
// `title`. The views are the real page (renderer-app-harness loads index.html's scripts in a vm);
// Simulation mode comes from window.api: appInfo().simulationOnly (the harness default: on) or
// getSettings().simulationMode.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const WF = 'software-development.yaml';
const summary = { running: 0, activeAgents: 0, waiting: { count: 0, sinceMinutes: null, step: null, runId: null }, last24h: { success: 0, failed: 0, rate: null, prevRate: null }, spent: { usd: 0, tokens: 0, perRunUsd: null, approx: false }, avgMinutes: null, avgRounds: null };
const view = (id, mock) => ({ id, runId: id, title: id, status: 'success', chip: 'success', mock, workflow: WF, workflowName: 'software-development', origin: { kind: 'manual' }, startedAt: '2026-10-01T10:00:00Z', minutes: 5, rounds: 1, usd: 0, tokens: 0, stations: [], result: { kind: 'none' } });

// api.runsBoard: two simulated runs only, listed when asked for (showSim), else counted as hidden
async function board(q = {}) {
  const runs = q.showSim ? [view('sim1', true), view('sim2', true)] : [];
  return {
    source: 'engine', summary: { ...summary, last24h: { ...summary.last24h, success: runs.length } }, attention: { items: [], total: 0 }, running: [],
    done: runs.length ? [{ key: '2026-10-01', day: 'today', totals: { runs: runs.length, success: runs.length, failed: 0, usd: 0 }, collapsed: false, runs }] : [],
    counts: { all: runs.length, running: 0, waiting: 0, success: runs.length, failed: 0 },
    workflows: [{ id: WF, name: 'software-development', count: runs.length }],
    origins: ['manual'], hiddenSim: q.showSim ? 0 : 2, totalRuns: runs.length,
  };
}
const simOff = { appInfo: async () => ({ simulationOnly: false }), getSettings: async () => ({ simulationMode: false }) };
const api = (extra = {}) => ({ runsBoard: board, runsBoardDetail: async () => null, listRuns: async () => ({ runs: [] }), ...extra });

async function openRuns(app) {
  await app.boot();
  app.run("state.workflowsTab = 'runs'; showView('workflows')");
  await app.settle(20);
}
const boardHtml = (app) => String(app.el('#runsboard-body').innerHTML || '');
const simBox = (app) => /<input\b[^>]*data-testid="runsboard-simulated"[^>]*>/.exec(boardHtml(app))?.[0] || '';
const boardCalls = (app) => app.callsTo('runsBoard').map(([q]) => q || {});
async function untickSim(app) {
  const target = { id: 'rnb-sim', value: '', checked: false, tagName: 'INPUT' };
  for (const fn of app.el('#runsboard-body').listeners.change || []) await fn({ type: 'change', target, preventDefault() {}, stopPropagation() {} });
  await app.settle(20);
}
// the visible "N simulated runs hidden · Show" line of the Runs screen, or null
function hiddenLine(app) {
  const html = boardHtml(app);
  const at = html.indexOf('data-testid="runsboard-sim-hidden"');
  if (at < 0) return null;
  const start = html.lastIndexOf('<', at);
  const tag = /^<([a-z0-9]+)/i.exec(html.slice(start))[1];
  const end = html.indexOf(`</${tag}>`, at);
  return html.slice(start, end < 0 ? undefined : end + tag.length + 3);
}

test('Runs, Simulation mode on: the first read asks for simulated runs and "Show simulated" is ticked', async () => {
  const app = loadApp({ api: api() });
  await openRuns(app);
  const calls = boardCalls(app);
  assert.ok(calls.length > 0, 'the board was read');
  assert.equal(calls[0].showSim, true, 'the first read lists simulated runs');
  assert.match(simBox(app), /\schecked\b/, 'the "Show simulated" box is ticked');
  assert.match(text(boardHtml(app)), /sim1/, 'a simulated run is listed');
  assert.equal(hiddenLine(app), null, 'nothing is hidden, no hidden line');
});

test('Runs, Simulation mode off: nothing changes, simulated runs are not asked for and the box is unticked', async () => {
  const app = loadApp({ api: api(simOff) });
  await openRuns(app);
  const calls = boardCalls(app);
  assert.ok(calls.length > 0, 'the board was read');
  assert.equal(!!calls[0].showSim, false, 'the first read leaves simulated runs out');
  assert.doesNotMatch(simBox(app), /\schecked\b/);
});

test('Runs: unticking "Show simulated" shows a visible line with the hidden count and a Show action', async () => {
  const app = loadApp({ api: api() });
  await openRuns(app);
  await untickSim(app);
  assert.equal(!!boardCalls(app).at(-1).showSim, false, 'the box reads the board again without simulated runs');
  const line = hiddenLine(app);
  assert.notEqual(line, null, 'no data-testid="runsboard-sim-hidden" line in the Runs screen');
  assert.match(text(line), /2 simulated runs hidden/, 'the count is in the visible text, not only in a title');
  assert.match(line, /<button\b[^>]*>\s*Show\s*<\/button>/, 'a Show button on the line');
});

// Artifacts reads its run groups through api.listArtifacts({ summary: true, showSim, ... })
async function openArtifacts(app) {
  await app.boot();
  app.run("showView('artifacts')");
  await app.settle(20);
}
const artCalls = (app) => app.callsTo('listArtifacts').map(([q]) => q || {}).filter((q) => q.summary);

test('Artifacts, Simulation mode on: the run groups include simulated runs by default', async () => {
  const app = loadApp({ api: api() });
  await openArtifacts(app);
  const calls = artCalls(app);
  assert.ok(calls.length > 0, 'the artifacts were read');
  assert.equal(calls[0].showSim, true, 'the first read lists simulated runs');
  assert.equal(app.el('#art-show-sim').checked, true, 'the "Show simulated" box is ticked');
});

test('Artifacts, Simulation mode off: simulated runs stay out', async () => {
  const app = loadApp({ api: api(simOff) });
  await openArtifacts(app);
  const calls = artCalls(app);
  assert.ok(calls.length > 0, 'the artifacts were read');
  assert.equal(!!calls[0].showSim, false);
});
