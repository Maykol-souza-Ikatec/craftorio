// #391 (#406, #407, #408) acceptance tests, written after the code from the issue's criteria: simulated runs
// listed by default in Simulation mode (Workflows › Runs, Artifacts) and the visible "hidden" line otherwise;
// the Run screen's way back to Runs; the Events tab as rows with a family filter, a count and the JSON only on
// demand; the "Saved to issue" date in the app's locale; the Builder's Run disabled with its reason until the
// workflow has a name and every desk a task. The page is the real one (renderer-app-harness.js): the fake DOM
// parses nothing, so a test reads the markup strings the views produced and reaches delegated listeners
// through the harness's click().
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

// ---- Workflows › Runs and Artifacts (#406) --------------------------------------------------------

const summary = { running: 0, activeAgents: 0, waiting: { count: 0, sinceMinutes: null, step: null, runId: null }, last24h: { success: 0, failed: 0, rate: null, prevRate: null }, spent: { usd: 0, tokens: 0, perRunUsd: null, approx: false }, avgMinutes: null, avgRounds: null };
const runView = (id) => ({ id, runId: id, title: id, status: 'success', chip: 'success', workflow: 'feature.yaml', workflowName: 'feature', origin: { kind: 'manual' }, startedAt: '2026-10-01T10:00:00Z', minutes: 5, rounds: 1, usd: 0, tokens: 0, stations: [], result: { kind: 'none' }, mock: true });
// the engine's runs:board: the two simulated runs when showSim is asked, none and hiddenSim 2 otherwise
function board(q = {}) {
  const runs = q.showSim ? [runView('sim1'), runView('sim2')] : [];
  return {
    source: 'engine', summary, attention: { items: [], total: 0 }, running: [],
    done: runs.length ? [{ key: '2026-10-01', day: 'today', totals: { runs: runs.length, success: runs.length, failed: 0, usd: 0 }, collapsed: false, runs }] : [],
    counts: { all: runs.length, running: 0, waiting: 0, success: runs.length, failed: 0 },
    workflows: [{ id: 'feature.yaml', name: 'feature', count: runs.length }], origins: ['manual'],
    hiddenSim: q.showSim ? 0 : 2, totalRuns: 2,
  };
}
const notSimulated = { appInfo: async () => ({ simulationOnly: false }), getSettings: async () => ({ simulationMode: false }) };

async function openRuns(api = {}) {
  const app = loadApp({ api: { runsBoard: async (q) => board(q), runsBoardDetail: async () => null, listRuns: async () => ({ runs: [] }), ...api } });
  await app.boot();
  app.run("state.workflowsTab = 'runs'; showView('workflows')");
  await app.settle(20);
  return app;
}
const boardHtml = (app) => String(app.el('#runsboard-body').innerHTML || '');
const boardCalls = (app) => app.callsTo('runsBoard').map(([q]) => q || {});

test('#406 Simulation mode: Workflows › Runs asks for the simulated runs by default and lists them', async () => {
  const app = await openRuns();
  assert.equal(boardCalls(app)[0]?.showSim, true, 'the first read of the board includes the simulated runs');
  const html = boardHtml(app);
  assert.match(html, /data-testid="runsboard-simulated"[^>]*checked/, 'the "Show simulated" box is checked');
  assert.match(html, /sim1/);
  assert.match(html, /sim2/);
  assert.equal(/data-testid="runsboard-hidden-sim"/.test(html), false, 'nothing is hidden, so no "hidden" line');
});

test('#406 not in Simulation mode: the simulated runs stay hidden and a visible line says how many, with Show', async () => {
  const app = await openRuns(notSimulated);
  assert.equal(boardCalls(app)[0]?.showSim, false);
  const html = boardHtml(app);
  const line = /<span[^>]*data-testid="runsboard-hidden-sim"[^>]*>([\s\S]*?)<\/span>/.exec(html);
  assert.ok(line, 'a "simulated runs hidden" line shows in the toolbar');
  assert.match(text(line[1]), /2 simulated runs hidden/);
  assert.match(line[1], /data-testid="runsboard-show-sim"/, 'with a Show button');
});

test('#406 the hidden line\'s Show reads the board again with the simulated runs, and the line goes away', async () => {
  const app = await openRuns(notSimulated);
  await app.click('[data-testid="runsboard-show-sim"]', { dataset: { rbAct: 'show_sim' }, within: ['#runsboard-body'] });
  await app.settle(20);
  assert.equal(boardCalls(app).at(-1)?.showSim, true);
  const html = boardHtml(app);
  assert.match(html, /sim1/);
  assert.equal(/data-testid="runsboard-hidden-sim"/.test(html), false);
});

test('#406 pt-BR: the hidden line reads in Portuguese', async () => {
  const app = await openRuns(notSimulated);
  app.sandbox.I18n.setLanguage('pt-BR');
  app.run("showView('workflows')");
  await app.settle(20);
  const line = /<span[^>]*data-testid="runsboard-hidden-sim"[^>]*>([\s\S]*?)<\/span>/.exec(boardHtml(app));
  assert.ok(line);
  assert.match(text(line[1]), /2 execuções simuladas ocultas/);
  assert.match(text(line[1]), /Mostrar/);
});

async function openArtifacts(api = {}) {
  const listArtifacts = async (q = {}) => ({ runs: [], hiddenSim: q.showSim ? 0 : 2 });
  const app = loadApp({ api: { listArtifacts, listRuns: async () => ({ runs: [] }), ...api } });
  await app.boot();
  app.run("showView('artifacts')");
  await app.settle(20);
  return app;
}
const artCalls = (app) => app.callsTo('listArtifacts').map(([q]) => q || {});

test('#406 Simulation mode: Artifacts asks for the simulated runs\' documents by default', async () => {
  const app = await openArtifacts();
  assert.ok(artCalls(app).length > 0, 'Artifacts read the runs');
  assert.equal(artCalls(app)[0].showSim, true);
  assert.equal(/data-testid="art-hidden-sim"/.test(String(app.el('#art-list').innerHTML)), false);
});

// the "Show simulated" box of Artifacts exists only in Simulation mode (sim-only): the line shows when it is off
test('#406 Simulation mode, the box turned off: Artifacts says how many simulated runs are hidden, with Show', async () => {
  const app = await openArtifacts();
  app.el('#art-show-sim').onchange({ target: { checked: false } });
  await app.settle(20);
  assert.equal(artCalls(app).at(-1)?.showSim, false);
  const html = String(app.el('#art-list').innerHTML);
  const line = /<span[^>]*data-testid="art-hidden-sim"[^>]*>([\s\S]*?)<\/span>/.exec(html);
  assert.ok(line, 'a "simulated runs hidden" line shows');
  assert.match(text(line[1]), /2 simulated runs hidden/);
  assert.match(line[1], /data-testid="art-show-sim"/);
});

// the mode decided at each visit (review of 0ba8559c): turned on after a first visit, the simulated runs
// show at the next one; the box the person turned off stays off at the next visit while the mode stays on
const leaveAndCome = async (app, view) => {
  app.run("showView('home')");
  await app.settle(20);
  app.run(view === 'runs' ? "state.workflowsTab = 'runs'; showView('workflows')" : "showView('artifacts')");
  await app.settle(20);
};
async function changeRunsBox(app, checked) {
  const target = { id: 'rnb-sim', value: checked, checked, tagName: 'INPUT' };
  for (const fn of app.el('#runsboard-body').listeners.change || []) await fn({ type: 'change', target, preventDefault() {}, stopPropagation() {} });
  await app.settle(20);
}

test('#406 Simulation mode turned on after a visit to Runs: the next visit lists the simulated runs', async () => {
  const app = await openRuns(notSimulated);
  assert.equal(boardCalls(app).at(-1)?.showSim, false);
  app.run('state.settings = { ...(state.settings || {}), simulationMode: true }');
  await leaveAndCome(app, 'runs');
  assert.equal(boardCalls(app).at(-1)?.showSim, true);
  assert.match(boardHtml(app), /sim1/);
});

test('#406 Runs: the "Show simulated" box turned off stays off at the next visit in Simulation mode', async () => {
  const app = await openRuns();
  await changeRunsBox(app, false);
  assert.equal(boardCalls(app).at(-1)?.showSim, false);
  await leaveAndCome(app, 'runs');
  assert.equal(boardCalls(app).at(-1)?.showSim, false);
  assert.match(boardHtml(app), /data-testid="runsboard-hidden-sim"/);
});

test('#406 Simulation mode turned on after a visit to Artifacts: the next visit asks for the simulated runs', async () => {
  const app = await openArtifacts(notSimulated);
  assert.equal(artCalls(app).at(-1)?.showSim, false);
  app.run('state.settings = { ...(state.settings || {}), simulationMode: true }');
  await leaveAndCome(app, 'artifacts');
  assert.equal(artCalls(app).at(-1)?.showSim, true);
});

test('#406 Artifacts: the "Show simulated" box turned off stays off at the next visit in Simulation mode', async () => {
  const app = await openArtifacts();
  app.el('#art-show-sim').onchange({ target: { checked: false } });
  await app.settle(20);
  await leaveAndCome(app, 'artifacts');
  assert.equal(artCalls(app).at(-1)?.showSim, false);
  assert.match(String(app.el('#art-list').innerHTML), /data-testid="art-hidden-sim"/);
});

test('#391 Artifacts\' "Show N more" goes through the catalogs: English and Portuguese', () => {
  const app = loadApp({ only: (s) => /i18n|app\.js$/.test(s) });
  const I18n = app.sandbox.I18n;
  assert.match(I18n.t('artifacts.show_n_more', { count: 50 }, 'en'), /^Show 50 more$/);
  const pt = I18n.t('artifacts.show_n_more', { count: 50 }, 'pt-BR');
  assert.match(pt, /50/);
  assert.equal(/Show|more/.test(pt), false, pt);
});

// ---- the Run screen (#407) -------------------------------------------------------------------------

const ts = (s) => `2026-10-01T12:00:${String(s).padStart(2, '0')}.000Z`;
const EVENTS = [
  { seq: 1, run_id: 'r1', ts: ts(0), type: 'workflow.started', workflow: 'feature' },
  { seq: 2, run_id: 'r1', ts: ts(1), type: 'step.transition', step_id: 'work', to: 'review' },
  { seq: 3, run_id: 'r1', ts: ts(2), type: 'session.stream', session_id: 's1', text: 'thinking about it' },
  { seq: 4, run_id: 'r1', ts: ts(3), type: 'session.stream', session_id: 's1', text: 'still thinking' },
  { seq: 5, run_id: 'r1', ts: ts(4), type: 'log', message: '[mock] local\n merge not executed' },
];

async function runScreen({ events = EVENTS, issueSaves, language } = {}) {
  const app = loadApp({ api: { runChain: async () => null, listActiveRuns: async () => [], listRuns: async () => ({ runs: [] }), runsBoard: async (q) => board(q), runsBoardDetail: async () => null } });
  await app.boot();
  if (language) app.sandbox.I18n.setLanguage(language);
  // the fake DOM answers every selector: the Events tab's box finds its rows only once it drew them
  const box = app.el('#tab-events');
  box.querySelector = (sel) => (sel === '.ev-rows' && !String(box.innerHTML).includes('ev-rows') ? null : app.el(sel));
  app.sandbox.__run = { id: 'r1', status: 'success', startedAt: Date.now() - 60000, finishedAt: Date.now(), workflow: 'feature', file: 'feature.yaml', inputs: {}, mock: true, issueSaves };
  app.sandbox.__events = events;
  app.run("(() => { const v = newRunView(); v.past = true; v.run = __run; v.events = __events; state.runs.set('r1', v); state.runId = 'r1'; })()");
  app.run("showView('run')");
  await app.settle();
  app.run('render()');
  await app.settle();
  return app;
}
async function eventsTab(opts) {
  const app = await runScreen(opts);
  app.run("state.tab = 'events'; render()");
  await app.settle();
  return app;
}
const rowsHtml = (app) => String(app.el('.ev-rows').innerHTML || '');
const rows = (app) => rowsHtml(app).match(/<tr class="ev"[^>]*>/g) || [];

test('#407 the run\'s title starts with a breadcrumb whose link reads Runs (pt-BR: Execuções)', async () => {
  for (const [language, label] of [[null, 'Runs'], ['pt-BR', 'Execuções']]) {
    const app = await runScreen({ language });
    const title = String(app.el('#run-screen-title').innerHTML);
    const nav = /<nav[^>]*data-testid="run-breadcrumb"[^>]*>([\s\S]*?)<\/nav>/.exec(title);
    assert.ok(nav, 'the title has a breadcrumb');
    assert.match(nav[0], /aria-label="[^"]+"/, 'the breadcrumb is a labelled navigation');
    const link = /<a[^>]*data-testid="run-breadcrumb-runs"[^>]*>([\s\S]*?)<\/a>/.exec(nav[1]);
    assert.ok(link, 'with a link back to the list');
    assert.equal(text(link[1]), label);
    assert.ok(title.indexOf('run-breadcrumb') < title.indexOf('run-screen-name'), 'before the run\'s name');
  }
});

test('#407 the breadcrumb\'s way back opens Workflows › Runs with this run\'s card', async () => {
  const app = await runScreen();
  app.run("openRunsOf('r1')");
  await app.settle(20);
  assert.equal(app.state().view, 'workflows');
  assert.equal(app.state().workflowsTab, 'runs');
  assert.equal(app.callsTo('runsBoard').map(([q]) => q || {}).at(-1)?.open, 'r1');
});

test('#407 Events render as table rows (time, type, step, summary), the JSON hidden, and "showing N of M"', async () => {
  const app = await eventsTab();
  assert.equal(rows(app).length, 5, 'one row per event');
  const html = rowsHtml(app);
  assert.equal(/<pre/.test(html), false, 'no JSON until asked');
  assert.match(html, /<code[^>]*>step\.transition<\/code>/, 'the type\'s code in mono');
  assert.match(html, /\[mock\] local merge not executed/, 'a one-line summary');
  assert.equal((html.match(/data-testid="run-event-json"/g) || []).length, 5, 'a View JSON per row');
  assert.match(text(html), /View JSON/);
  assert.equal(String(app.el('.ev-count').textContent), 'Showing 5 of 5');
  const toolbar = String(app.el('#tab-events').innerHTML);
  for (const f of ['all', 'step', 'session', 'log', 'other']) assert.match(toolbar, new RegExp(`data-testid="run-events-chip-${f}"`), f);
  assert.match(toolbar, /data-testid="run-events-search"/);
});

test('#407 an Events chip filters the rows by type and the count follows', async () => {
  const app = await eventsTab();
  await app.click('[data-testid="run-events-chip-session"]', { dataset: { evFamily: 'session' }, within: ['#tab-events'] });
  assert.equal(rows(app).length, 2);
  assert.match(rowsHtml(app), /data-family="session"/);
  assert.equal(/data-family="(step|log|other)"/.test(rowsHtml(app)), false);
  assert.equal(String(app.el('.ev-count').textContent), 'Showing 2 of 5');
  await app.click('[data-testid="run-events-chip-all"]', { dataset: { evFamily: 'all' }, within: ['#tab-events'] });
  assert.equal(rows(app).length, 5);
});

test('#407 the Events search keeps the matching rows', async () => {
  const app = await eventsTab();
  app.el('.ev-search').oninput({ target: { value: 'merge' } });
  await app.settle();
  assert.equal(rows(app).length, 1);
  assert.equal(String(app.el('.ev-count').textContent), 'Showing 1 of 5');
  app.el('.ev-search').oninput({ target: { value: '' } });
  await app.settle();
});

test('#407 View JSON shows that event\'s JSON only, and a second click hides it', async () => {
  const app = await eventsTab();
  await app.click('[data-ev-json="2"]', { dataset: { evJson: '2' }, within: ['#tab-events'] });
  const pres = rowsHtml(app).match(/<pre>[\s\S]*?<\/pre>/g) || [];
  assert.equal(pres.length, 1);
  assert.match(pres[0], /review/);
  assert.match(text(rowsHtml(app)), /Hide JSON/);
  await app.click('[data-ev-json="2"]', { dataset: { evJson: '2' }, within: ['#tab-events'] });
  assert.equal(/<pre/.test(rowsHtml(app)), false);
});

test('#407 pt-BR: the Events tab has no English (types translated, Ver JSON, Mostrando N de M)', async () => {
  const app = await eventsTab({ language: 'pt-BR' });
  const html = rowsHtml(app);
  assert.match(text(html), /Ver JSON/);
  assert.match(text(html), /Passo/);
  assert.match(text(html), /Sessão/);
  assert.equal(/View JSON|>Step<|>Session<|>Action</.test(html), false);
  assert.equal(String(app.el('.ev-count').textContent), 'Mostrando 5 de 5');
});

test('#391 pt-BR: the "Saved to issue" date follows the app locale, not en-US', async () => {
  const at = '2026-10-01T12:00:00.000Z';
  const app = await runScreen({ language: 'pt-BR', issueSaves: [{ number: 7, url: 'https://example.test/issues/7', mode: 'comment', at }] });
  const html = text(app.el('#run-summary').innerHTML);
  assert.match(html, /Salvo na issue/);
  assert.match(html, /01\/10\/2026/, html);
  assert.equal(/10\/1\/2026|\b(AM|PM)\b/.test(html), false, html);
});

// ---- the Builder (#408) ---------------------------------------------------------------------------

const desk = (id, brief) => ({ id, kind: 'agent', brief, context: true, access: 'read', agent: { source: 'custom', agentId: null, name: '', appearance: null, provider: 'claude', model: 'claude-opus-5-5', effort: 'default', system_prompt: '', skills: [] } });

async function builderWith(spec, language) {
  const app = loadApp();
  await app.boot();
  if (language) app.sandbox.I18n.setLanguage(language);
  app.run("state.workflowsTab = 'builder'; showView('workflows')");
  await app.settle(20);
  app.sandbox.__spec = spec;
  await app.run("window.openSpecInBuilder({ spec: __spec, mode: 'full' })");
  await app.settle(20);
  return app;
}
const runBtn = (app) => app.el('#wb-run');
const reason = (app) => app.el('#wb-run-reason');

test('#408 an unnamed workflow with an empty task: Run is disabled and the reason says what is missing', async () => {
  const app = await builderWith({ name: '', description: '', category: 'build', steps: [desk('step_1', '')] });
  assert.equal(runBtn(app).disabled, true);
  assert.equal(reason(app).classList.contains('hidden'), false, 'the reason shows');
  assert.equal(String(reason(app).textContent), 'Missing: name, step 1 task');
});

test('#408 Run is enabled once the name and every task are filled', async () => {
  const app = await builderWith({ name: '', description: '', category: 'build', steps: [desk('step_1', 'Write the doc')] });
  assert.equal(runBtn(app).disabled, true);
  assert.equal(String(reason(app).textContent), 'Missing: name');
  app.el('#wb-name').oninput({ target: { value: 'my-flow' } });
  await app.settle();
  assert.equal(runBtn(app).disabled, false);
  assert.equal(reason(app).classList.contains('hidden'), true, 'no reason left');
});

test('#408 pt-BR: the reason and the selected desk\'s labels are in Portuguese', async () => {
  const app = await builderWith({ name: '', description: '', category: 'build', steps: [desk('step_1', '')] }, 'pt-BR');
  assert.equal(String(reason(app).textContent), 'Falta: nome, tarefa do passo 1');
  const panel = text(app.el('#wb-panel').innerHTML);
  for (const en of ['A person', 'An AI agent', 'Import an agent', 'Random agent', 'Read-only', 'Can edit files and run commands']) {
    assert.equal(panel.includes(en), false, `"${en}" in the pt-BR panel`);
  }
  assert.match(panel, /Pode editar arquivos e rodar comandos/);
  assert.match(panel, /Padrão/, 'the effort reads Padrão, not "default"');
  const categories = text(app.el('#wb-category').innerHTML);
  assert.ok(categories.length > 0, 'the category list is drawn');
  for (const en of ['Plan & Design', 'Code & Build', 'Monitor & Improve']) assert.equal(categories.includes(en), false, en);
});
