// #417 acceptance tests (written before the code): the notification center keeps ONE item per run, its
// started item updated in place with the run's final state (today a run adds "started" and "finished",
// two items); the item carries the issue key as the Backlog shows it (L-1 for a local issue, not "#1")
// and its title; the "Roadmap finished" notice goes through the i18n catalogue (pt-BR: "Roadmap
// concluído: demo-app"), its disabled-stages variant too, and leads to the Roadmap. The OS notifications
// (the service's 'notify' events) and the notify settings keep their behaviour.
//
// Seams: the engine service of test/service/helpers.js (makeService: a temporary workspace, simulated runs)
// and its notifications:list channel, what the notification center (packages/ui-kit/notification-center.js)
// reads; the roadmap service area on a small ctx (as roadmap-stage-end-check-749.test.js), its dispatchRoadmaps,
// with ctx.notify recording the notices it gives; the interface language set through settings:set (the
// service's interface-language area).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const roadmaps = require('../../domains/roadmap/roadmap');
const I18n = require('@craftorio/shared/i18n');
const { makeService, startRunAtWork, until, watchRuns } = require('../service/helpers');

// one agent turn, no human gate: a simulated run starts and ends on its own
const ONE_TURN = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: one-turn
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "do the work"
`;

async function setup(t) {
  const { service, api } = makeService(t);
  fs.writeFileSync(path.join(service.workspace().workflows, 'one-turn.yaml'), ONE_TURN);
  const { finished } = watchRuns(service);
  const shown = [];
  service.events.on('notify', (n) => shown.push(n));
  return { service, api, finished, shown };
}

// a simulated one-turn run started and awaited to its end; → its runId
async function runToEnd(s, extra = {}) {
  const { runId } = await s.api['run:start']({ file: 'one-turn.yaml', inputs: {}, mock: true, ...extra });
  await until(() => s.finished.has(runId));
  return runId;
}

// a simulated one-turn run stopped during its agent turn (cancelled); → its runId
async function runCancelled(t, s) {
  const { runId } = await startRunAtWork(t, s.service, s.api, { file: 'one-turn.yaml', inputs: {}, mock: true });
  s.api['run:stop']({ runId });
  await until(() => s.finished.has(runId));
  return runId;
}

// the notification center's items of a run, as the panel lists them
async function itemsOf(api, runId) {
  const { items } = await api['notifications:list']({ limit: 100 });
  return items.filter((n) => n.runId === runId || n.target?.runId === runId);
}

test('#417 two runs make two notification items, each showing its final state', async (t) => {
  const s = await setup(t);
  const ok = await runToEnd(s);
  const stopped = await runCancelled(t, s);
  assert.equal(s.finished.get(ok), 'success');
  assert.equal(s.finished.get(stopped), 'cancelled');
  const a = await itemsOf(s.api, ok);
  const b = await itemsOf(s.api, stopped);
  assert.equal(a.length + b.length, 2, `items: ${[...a, ...b].map((n) => n.title).join(' | ')}`);
  assert.equal(a.length, 1);
  assert.equal(b.length, 1);
  assert.match(a[0].title, /succeeded/);
  assert.match(b[0].title, /cancelled/);
  assert.doesNotMatch(a[0].title, /started/);
  assert.doesNotMatch(b[0].title, /started/);
});

test('#417 a single run started and finished makes one item, its final state', async (t) => {
  const s = await setup(t);
  const runId = await runToEnd(s);
  const items = await itemsOf(s.api, runId);
  assert.equal(items.length, 1, `items: ${items.map((n) => n.title).join(' | ')}`);
  assert.equal(items[0].title, 'Run succeeded: one-turn');
});

test('#417 the item of a run on a local-backlog issue carries its key L-1 and its title, not "#1"', async (t) => {
  const s = await setup(t);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'notif-417-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await s.api['projects:create']({ name: 'demo-app', folder });
  const backlog = await s.api['backlog:create-issue']({ projectId: p.id, title: 'Tidy the settings page' });
  const issue = (backlog?.issues || []).find((i) => i.title === 'Tidy the settings page');
  assert.equal(issue?.number, 1, 'the local backlog\'s first issue');
  const runId = await runToEnd(s, { projectId: p.id, issues: [{ number: 1, url: '', title: 'Tidy the settings page', local: true }], confirmed: true });
  // (how many items the run has is the first tests' matter: here, what each one says of its issue)
  const items = await itemsOf(s.api, runId);
  assert.ok(items.length >= 1, 'the run has an item');
  for (const n of items) {
    const text = JSON.stringify(n);
    assert.ok(text.includes('L-1'), text);
    assert.ok(!/#1\b/.test(text), text);
    assert.ok(text.includes('Tidy the settings page'), text);
  }
});

test('#417 unchanged: the OS notifications still show a run\'s start and end; Notify runs off shows none and still records the run', async (t) => {
  const s = await setup(t);
  const runId = await runToEnd(s);
  const mine = (id) => s.shown.filter((n) => n.target?.runId === id).map((n) => n.event).join(' ');
  assert.equal(mine(runId), 'started succeeded');
  s.api['settings:set']({ notifyRuns: false });
  const quiet = await runToEnd(s);
  assert.equal(mine(quiet), '');
  assert.equal((await itemsOf(s.api, quiet)).length >= 1, true, 'the center still lists the run');
});

// ---- the notification center's area on a real index: which notices update the run's item --------
// Seam: packages/engine/service/areas/notifications.js's notify (what runs.js, the restart and the memory guard
// call), with the workspace's own SQLite index; the notices come from the notifier's public builders.

const { EventEmitter } = require('events');
const { openStore } = require('../../domains/workspace/store');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const notifier = require('../../domains/workspace/notifications');

function centre(t) {
  const ws = setupWorkspace(fs.mkdtempSync(path.join(os.tmpdir(), 'notif-417-centre-')), { persist: false });
  const store = openStore(ws);
  t.after(() => { try { store.close(); } catch { /* closed */ } fs.rmSync(ws.root, { recursive: true, force: true }); });
  const events = new EventEmitter();
  const shown = [];
  events.on('notify', (n) => shown.push(n));
  const area = require('../../service/areas/notifications')({ ws, store, events });
  const list = () => store.notifications({ limit: 100 });
  const titles = (runId) => list().filter((n) => n.runId === runId).map((n) => n.title);
  return { area, store, list, titles, shown };
}
const RUN_INFO = { workflow: 'feature', project: 'demo-app', mock: true };
const started = (runId) => notifier.runNotice({ type: 'workflow.started', run_id: runId }, RUN_INFO);
const finished = (runId, status = 'success') => notifier.runNotice({ type: 'workflow.finished', run_id: runId, status }, RUN_INFO);

test('#417 a gate\'s wait updates the run\'s one item, and its end updates the same item again (same id, unread again)', (t) => {
  const c = centre(t);
  c.area.notify(started('run-g'), { projectId: 'demo-app', issue: 'L-1' });
  const [first] = c.list();
  c.store.markRead([first.id]);
  assert.equal(c.list()[0].readAt === null, false, 'read before the wait');
  c.area.notify(notifier.runNotice({ type: 'approval.requested', run_id: 'run-g', step_id: 'review', message: 'Approve the plan' }, RUN_INFO), { projectId: 'demo-app', issue: 'L-1' });
  assert.deepEqual(c.titles('run-g'), ['Waiting for you: feature']);
  assert.equal(c.list()[0].id, first.id);
  assert.equal(c.list()[0].readAt, null, 'the wait makes the item unread again');
  c.area.notify(finished('run-g'), { projectId: 'demo-app', issue: 'L-1' });
  assert.deepEqual(c.titles('run-g'), ['Run succeeded: feature']);
  assert.equal(c.list()[0].id, first.id);
});

test('#417 memory, fallback, stray-process and chain notices stay items of their own; the run\'s end never overwrites them', (t) => {
  const c = centre(t);
  c.area.notify(started('run-m'));
  c.area.notify(notifier.runNotice({ type: 'process.killed', run_id: 'run-m', notify: true, step_id: 'work', command_line: 'npm test', bytes: 3 * 1024 ** 3, limit_bytes: 2 * 1024 ** 3 }, RUN_INFO));
  c.area.notify(notifier.runNotice({ type: 'agent.fallback', run_id: 'run-m', agent: 'dev', step_id: 'work', from: 'claude', to: 'codex', reason: 'usage limit' }, RUN_INFO));
  c.area.notify(notifier.strayNotice({ pid: 42, runId: 'run-m', commandLine: 'node server.js', cpuShare: 0.5 }));
  c.area.notify(notifier.chainNotice({ runId: 'run-m', workflow: 'feature', state: 'paused', message: 'the next run could not start' }));
  const before = c.list().filter((n) => n.runId === 'run-m').map((n) => `${n.id} ${n.type} ${n.title}`);
  assert.equal(before.length, 5, before.join(' | '));
  c.area.notify(finished('run-m', 'failed'));
  const after = c.list().filter((n) => n.runId === 'run-m');
  assert.equal(after.length, 5, after.map((n) => n.title).join(' | '));
  assert.deepEqual(after.filter((n) => !/^Run failed: feature/.test(n.title)).map((n) => `${n.id} ${n.type} ${n.title}`), before.slice(0, 4),
    'the four notices after the start are untouched');
  const lifecycleItem = after.find((n) => /^Run failed: feature/.test(n.title));
  assert.ok(lifecycleItem, 'the started item now shows the run failed');
  assert.equal(after.filter((n) => /^Run started/.test(n.title)).length, 0);
  // the OS still showed every notice: start, memory, fallback, stray, chain, end
  assert.equal(c.shown.filter((n) => n.target?.runId === 'run-m').length, 6);
});

test('#417 a run interrupted by a restart updates its started item and keeps its project and issue', (t) => {
  const c = centre(t);
  c.area.notify(started('run-i'), { projectId: 'demo-app', issue: 'L-3' });
  c.area.notify(notifier.interruptedNotice({ runId: 'run-i', workflow: 'feature', project: 'demo-app', mock: true }));
  const items = c.list().filter((n) => n.runId === 'run-i');
  assert.equal(items.length, 1, items.map((n) => n.title).join(' | '));
  assert.match(items[0].title, /interrupted/);
  assert.equal(items[0].projectId, 'demo-app');
  assert.equal(items[0].issue, 'L-3');
});

test('#417 notices without a run never merge, and two runs keep two items whatever their order', (t) => {
  const c = centre(t);
  c.area.notify(started('run-1'));
  c.area.notify(started('run-2'));
  c.area.notify(notifier.liveRoadmapNotice({ project: { id: 'demo-app', name: 'demo-app' }, refill: { status: 'added', added: 2 } }));
  c.area.notify(notifier.liveRoadmapNotice({ project: { id: 'demo-app', name: 'demo-app' }, refill: { status: 'added', added: 1 } }));
  c.area.notify(finished('run-1'));
  c.area.notify(finished('run-2', 'cancelled'));
  const items = c.list();
  assert.equal(items.length, 4, items.map((n) => n.title).join(' | '));
  assert.deepEqual(c.titles('run-1'), ['Run succeeded: feature']);
  assert.deepEqual(c.titles('run-2'), ['Run cancelled: feature']);
  // an updated item keeps its place in the list (newest first by when it was added)
  assert.deepEqual(items.filter((n) => n.runId).map((n) => n.runId), ['run-2', 'run-1']);
});

// ---- the roadmap-finished notice ----------------------------------------------------------------

const RUN = '20261208-090000-roadmap417';
const item = (id, extra) => ({ id, workflow: 'one-turn.yaml', inputs: { task: `task ${id}` }, status: 'planned', mock: false, ...extra });

// a running roadmap of project "demo-app" whose last running item is skipped: the next dispatch finishes it.
// `disabledStage`: a disabled stage with work left (left out, #284). → the notices the roadmap area gave
async function finishRoadmap(t, { language, disabledStage = false }) {
  const { service, api } = makeService(t);
  t.after(() => I18n.setLanguage('en'));
  api['settings:set']({ language: { interface: language } });
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'one-turn.yaml'), ONE_TURN);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'notif-417-roadmap-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo-app', folder });
  const stages = [{ id: 's1', name: 'Stage one', note: '', items: [item('i1', { status: 'running', runId: RUN })] }];
  if (disabledStage) stages.push({ id: 's2', name: 'Stage two', note: '', disabled: true, items: [item('i2')] });
  roadmaps.writeRoadmap(ws.backlog, p.id, { state: 'running', simulated: false, error: null, pausedBy: null, scope: null, stages });
  const notices = [];
  const ctx = {
    ws,
    active: new Map(),
    slotProblem: () => 'every slot is busy',
    memoryHold: async () => false,
    refillRoadmap: () => {},
    roadmapRelease: async () => false,
    appUpdateEvent: () => false,
    budgetBlock: () => null,
    notify: (n, extra) => notices.push({ ...n, extra: extra || null }),
    events: { emit: () => {} },
    withPrState: (pr) => ({ ...pr, state: 'open' }),
    refreshPr: async (pr) => ({ ...pr, state: 'open' }),
    afterStageEnded: () => null,
  };
  ctx.active.set(RUN, { runId: RUN, projectId: p.id, status: 'running', approvals: new Map(), pendingGates: () => [], displayNames: () => ({ steps: {} }) });
  const area = require('../../service/areas/roadmap')(ctx);
  await area.dispatchRoadmaps({ readPrs: false });
  roadmaps.skipItem(ws.backlog, p.id, 'i1', 'skipped by the owner');
  ctx.active.delete(RUN);
  await area.dispatchRoadmaps({ readPrs: false });
  assert.equal(roadmaps.readRoadmap(ws.backlog, p.id).state, 'done', 'the roadmap finished');
  return { notices, projectId: p.id };
}

// the notice of the finished roadmap: the last "succeeded" notice that is not a run's
const finishedNotice = (notices) => notices.filter((n) => n.event === 'succeeded' && !n.target?.runId).pop();

test('#417 the roadmap-finished notice in pt-BR: "Roadmap concluído: demo-app", no English', async (t) => {
  const { notices } = await finishRoadmap(t, { language: 'pt-BR' });
  const n = finishedNotice(notices);
  assert.ok(n, `notices: ${notices.map((x) => x.title).join(' | ')}`);
  assert.ok(n.title.includes('Roadmap concluído'), n.title);
  assert.ok(n.title.includes('demo-app'), n.title);
  assert.ok(!n.title.includes('Roadmap finished'), n.title);
  assert.ok(!/Every stage|is done/.test(n.body), n.body);
});

test('#417 the roadmap-finished notice in pt-BR with a disabled stage left out: its variant is not English either', async (t) => {
  const { notices } = await finishRoadmap(t, { language: 'pt-BR', disabledStage: true });
  const n = finishedNotice(notices);
  assert.ok(n, `notices: ${notices.map((x) => x.title).join(' | ')}`);
  assert.ok(n.title.includes('Roadmap concluído'), n.title);
  assert.ok(!/Every enabled stage|disabled stage/.test(n.body), n.body);
  assert.ok(n.body.includes('demo-app'), n.body);
});

test('#417 the roadmap-finished notice in English names the project and leads to its Roadmap', async (t) => {
  const { notices, projectId } = await finishRoadmap(t, { language: 'en' });
  const n = finishedNotice(notices);
  assert.ok(n, `notices: ${notices.map((x) => x.title).join(' | ')}`);
  assert.match(n.title, /^Roadmap finished/);
  assert.ok(n.title.includes('demo-app'), n.title);
  assert.equal(n.body, 'Every stage of demo-app is done.');
  assert.equal(n.target?.view, 'roadmap');
  assert.equal(n.target?.projectId, projectId);
});
