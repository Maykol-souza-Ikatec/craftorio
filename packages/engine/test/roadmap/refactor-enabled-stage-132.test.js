// #132: a refactor issue goes on the roadmap enabled; what must keep working in the roadmap store
// (packages/engine/domains/roadmap/roadmap.js) for roadmaps saved before: a stage saved as the waiting refactor
// stage (#435, "Refactor (waiting for your OK)" / "Refactor (aguardando seu OK)") still loads, the owner can turn
// it on and that drops the suffix; the owner can still disable any stage by hand (#284); an enabled Refactor
// stage proposed to a roadmap goes at its end, enabled. Legacy guards: expected green before and after the change.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const roadmaps = require('../../domains/roadmap/roadmap');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refactor-enabled-132-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const item = (id, number, status = 'planned', workflow = 'w.yaml') => ({
  id, workflow, workflowName: 'w', inputs: {}, mock: false, number, url: `https://x/${number}`, title: `#${number}`, body: '',
  issues: [{ number, url: `https://x/${number}`, title: `#${number}` }], status, runId: null, runs: [], error: null,
});
const write = (dir, state, stages) => fs.writeFileSync(path.join(dir, 'p1.roadmap.json'),
  JSON.stringify({ state, simulated: false, error: null, pausedBy: null, scope: null, updatedAt: null, stages }));
const legacy = (name) => [
  { id: 's1', name: 'One', note: '', items: [item('a', 1, 'done')] },
  { id: 'sw', name, note: '', disabled: true, waiting: true, items: [item('b', 2, 'planned', 'refactor.yaml')] },
];

test('#132 a roadmap saved with a waiting refactor stage still loads, disabled and marked waiting', (t) => {
  const dir = tmp(t);
  write(dir, 'paused', legacy('Refactor (waiting for your OK)'));
  const s = roadmaps.readRoadmap(dir, 'p1').stages.find((x) => x.id === 'sw');
  assert.equal(s.name, 'Refactor (waiting for your OK)');
  assert.equal(s.disabled, true);
  assert.equal(s.waiting, true);
});

for (const name of ['Refactor (waiting for your OK)', 'Refactor (aguardando seu OK)']) {
  test(`#132 turning on a stage saved as "${name}" enables it and names it "Refactor"`, (t) => {
    const dir = tmp(t);
    write(dir, 'paused', legacy(name));
    const stored = roadmaps.readRoadmap(dir, 'p1').stages;
    roadmaps.saveStages(dir, 'p1', stored.map((s) => (s.id === 'sw' ? { ...s, disabled: false } : s)));
    const s = roadmaps.readRoadmap(dir, 'p1').stages.find((x) => x.id === 'sw');
    assert.equal(!!s.disabled, false);
    assert.equal(!!s.waiting, false);
    assert.equal(s.name, 'Refactor');
  });
}

test('#132 #284 the owner disables a plain Refactor stage by hand: disabled, its name unchanged, no waiting marker', (t) => {
  const dir = tmp(t);
  write(dir, 'paused', [
    { id: 's1', name: 'One', note: '', items: [item('a', 1)] },
    { id: 'sr', name: 'Refactor', note: '', items: [item('b', 2, 'planned', 'refactor.yaml')] },
  ]);
  const stored = roadmaps.readRoadmap(dir, 'p1').stages;
  roadmaps.saveStages(dir, 'p1', stored.map((s) => (s.id === 'sr' ? { ...s, disabled: true } : s)));
  const s = roadmaps.readRoadmap(dir, 'p1').stages.find((x) => x.id === 'sr');
  assert.equal(s.disabled, true);
  assert.equal(s.name, 'Refactor');
  assert.equal(!!s.waiting, false);
  // and turned on again
  roadmaps.saveStages(dir, 'p1', roadmaps.readRoadmap(dir, 'p1').stages.map((x) => (x.id === 'sr' ? { ...x, disabled: false } : x)));
  assert.equal(!!roadmaps.readRoadmap(dir, 'p1').stages.find((x) => x.id === 'sr').disabled, false);
});

test('#132 #284 the owner disables any other stage by hand as before', (t) => {
  const dir = tmp(t);
  write(dir, 'paused', [
    { id: 's1', name: 'One', note: '', items: [item('a', 1)] },
    { id: 's2', name: 'Two', note: '', items: [item('b', 2)] },
  ]);
  const stored = roadmaps.readRoadmap(dir, 'p1').stages;
  roadmaps.saveStages(dir, 'p1', stored.map((s) => (s.id === 's1' ? { ...s, disabled: true } : s)));
  assert.deepEqual(roadmaps.readRoadmap(dir, 'p1').stages.map((s) => !!s.disabled), [true, false]);
});

test('#132 an enabled Refactor stage proposed to a roadmap goes at its end, enabled', (t) => {
  const dir = tmp(t);
  write(dir, 'done', [{ id: 's1', name: 'One', note: '', items: [item('a', 1, 'done')] }]);
  roadmaps.propose(dir, 'p1', { stages: [{ name: 'Refactor', items: [{ workflow: 'refactor.yaml', workflowName: 'Refactor', issues: [{ number: 7 }] }] }] }, { issues: [] });
  const r = roadmaps.readRoadmap(dir, 'p1');
  assert.deepEqual(r.stages.map((s) => s.name), ['One', 'Refactor']);
  assert.equal(!!r.stages[1].disabled, false);
  assert.equal(!!r.stages[1].waiting, false);
  assert.equal(r.stages[1].items[0].workflow, 'refactor.yaml');
});
