// #160 internals: the shared layout (RoadmapModel.reorganizeLayout), the refs the engine keeps, the
// answer's `seen` and when an 'auto' question may become a reorganize turn (po-reorganize.js turnPlanned).
const test = require('node:test');
const assert = require('node:assert');
const { reorganizeLayout } = require('@craftorio/shared/roadmap-model');
const { reorganized } = require('../../domains/roadmap/roadmap-reorganize');
const poReorganize = require('../../domains/po/po-reorganize');

const planned = (id, n) => ({ id, status: 'planned', workflow: 'feature.yaml', issues: [{ number: n, title: `Issue ${n}` }] });
const running = (id, n) => ({ ...planned(id, n), status: 'running', runId: `run-${id}` });
const roadmap = () => ({
  state: 'running',
  stages: [
    { id: 's1', items: [running('a', 1)] },
    { id: 's2', items: [planned('b', 2)] },
    { id: 's3', items: [planned('c', 3)] },
    { id: 'rf', disabled: true, waiting: true, items: [planned('r', 9)] },
  ],
});

test('reorganizeLayout: held stages stay, slots fill in order, new stages go before the waiting refactor stage', () => {
  const out = reorganizeLayout(roadmap().stages, 3);
  assert.deepStrictEqual(out.map((e) => (e.held ? `held:${e.stage.id}` : e.removed ? `removed:${e.stage.id}` : `${e.stage?.id || 'new'}:${e.wanted}`)),
    ['held:s1', 's2:0', 's3:1', 'new:2', 'held:rf']);
  assert.deepStrictEqual(reorganizeLayout(roadmap().stages, 1).filter((e) => e.removed).map((e) => e.stage.id), ['s3']);
});

test('reorganized: an issue no planned item has is left out (taken off the roadmap since the proposal)', () => {
  const out = reorganized(roadmap(), { stages: [{ items: [{ workflow: 'feature.yaml', issues: [2, 3, 42] }] }] });
  const items = out.flatMap((s) => s.items || []);
  assert.ok(!items.some((x) => (x.issues || []).some((i) => (i.number ?? i) === 42)));
  assert.deepStrictEqual(out.map((s) => s.id || 'new'), ['s1', 'new', 'rf']);
});

test('normalize: the answer carries the planned items the turn read', () => {
  const data = { roadmap: roadmap(), issues: [] };
  const answer = poReorganize.normalize({ summary: 's', groups: [{ name: 'g', issues: [2, 3], workflow: 'feature.yaml', stage: 1, reason: 'r' }] }, { data, workflows: [{ file: 'feature.yaml' }] });
  assert.deepStrictEqual(answer.seen, ['b', 'c']);
});

test('turnPlanned: attached issues off the roadmap keep a plan turn', () => {
  const data = { roadmap: roadmap(), issues: [2, 3, 77].map((number) => ({ number })) };
  assert.strictEqual(poReorganize.turnPlanned(data, []), true);
  assert.strictEqual(poReorganize.turnPlanned(data, [2, 3]), true);
  assert.strictEqual(poReorganize.turnPlanned(data, [2, 77]), false);
  assert.strictEqual(poReorganize.turnPlanned(data, [2, 500]), true, 'a number the backlog does not know is not an attached issue');
  assert.strictEqual(poReorganize.turnPlanned({ roadmap: { stages: [{ id: 's1', items: [running('a', 1)] }] } }, []), false);
});
