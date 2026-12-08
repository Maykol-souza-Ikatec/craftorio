// packages/ui-kit/run-queue.js (#424): the sidebar's run queue indicator texts, shared with the Runs screen's Queue
// and Waiting sections. Browser: window.RunQueue; Node: module.exports (indicatorText, reasonText, waitsText).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const load = () => require(path.join(__dirname, '..', 'run-queue.js'));
const q = (queued, waiting) => ({ queued: Array(queued).fill({}), waiting: Array(waiting).fill({}) });

test('#424 indicatorText: "2 queued · 3 waiting", a part at zero left out, empty when both are zero', () => {
  const { indicatorText } = load();
  assert.equal(indicatorText(q(2, 3)), '2 queued · 3 waiting');
  assert.equal(indicatorText(q(1, 0)), '1 queued');
  assert.equal(indicatorText(q(0, 1)), '1 waiting');
  assert.equal(indicatorText(q(0, 0)), '');
  assert.equal(indicatorText(null), '');
});

test('#424 reasonText: a new run waits for a free slot; a returning run says it goes back to fix its PR', () => {
  const { reasonText } = load();
  assert.match(reasonText({ reason: 'slot' }), /free run slot/);
  assert.match(reasonText({ reason: 'returning', pr: 12 }), /PR #12/);
  assert.match(reasonText({ reason: 'returning' }), /going back to work/);
});

test("#424 waitsText: a merge or a person's answer", () => {
  const { waitsText } = load();
  assert.match(waitsText({ waits: 'merge' }), /merge/);
  assert.match(waitsText({ waits: 'gate' }), /person's answer/);
});

// Review round 2: RunQueue.openEntry (the panel's and the Runs screen's link) on a roadmap item of another project,
// with the Backlog of the app's project already read: the Roadmap shows the item's project and scrolls to its stage
// there. Seam: the real page (renderer-app-harness.js, its fake DOM); the scroll is caught on the stage's element,
// and what #bl-list shows at that moment is the roadmap the person sees scrolled.
const { loadApp } = require('./renderer-app-harness');

const PROJECTS = [
  { id: 'p1', name: 'Project One', repo: 'https://github.com/o/one' },
  { id: 'p2', name: 'Project Two', repo: 'https://github.com/o/two' },
];
const ref = (number, title) => ({ number, title, url: `https://github.com/o/r/issues/${number}` });
const roadmapItem = (id, number, title) => ({ id, status: 'planned', workflow: 'feature.yaml', workflowName: 'Feature', inputs: {}, runId: null, runs: [], issues: [ref(number, title)], number, title });
const backlogOf = (stages) => ({ platform: 'github', syncedAt: '2026-12-07T00:00:00Z', issues: [], epics: [], roadmap: { state: 'running', stages } });
const BACKLOGS = {
  p1: backlogOf([{ id: 's1', name: 'One', note: '', items: [roadmapItem('i1', 11, 'Only item of Project One')] }]),
  p2: backlogOf([
    { id: 's21', name: 'First', note: '', items: [roadmapItem('i21', 21, 'Running item of Project Two')] },
    { id: 's22', name: 'Second', note: '', items: [roadmapItem('i22', 22, 'Queued item of Project Two')] },
  ]),
};
const projectOf = (arg) => (typeof arg === 'object' && arg ? arg.projectId : arg);

test('#424 openEntry of another project\'s roadmap item: the Roadmap shows that project, scrolled to the item\'s stage', async () => {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', 'craftorio.backlogProject': 'p1' },
    api: {
      listProjects: async () => PROJECTS,
      getSettings: async () => ({ lastProject: 'p1' }),
      getBacklog: async (arg) => BACKLOGS[projectOf(arg)] || null,
      syncBacklog: async (arg) => BACKLOGS[projectOf(arg)] || null,
      runQueue: async () => ({ queued: [], waiting: [] }),
    },
  });
  await app.boot();
  app.run("showView('backlog')");
  await app.settle(20);
  // the stage the item is in: stage 2 (index 1); what the list showed when it was scrolled to
  const scrolledWith = [];
  const stage2 = app.el('#bl-list .rm-stage[data-stage="1"]');
  stage2.scrollIntoView = () => { scrolledWith.push(String(app.el('#bl-list').innerHTML || '')); };
  app.run("window.RunQueue.openEntry({ runId: null, itemId: 'i22', projectId: 'p2', stage: 2, title: 'Queued item of Project Two', issue: 22, reason: 'slot', returning: false })");
  await app.settle(40);
  const shown = scrolledWith.at(-1) || '';  assert.deepEqual(
    [app.run('window.CurrentProject.get()'), scrolledWith.length > 0, shown.includes('Queued item of Project Two'), shown.includes('Only item of Project One')],
    ['p2', true, true, false],
  );
});
