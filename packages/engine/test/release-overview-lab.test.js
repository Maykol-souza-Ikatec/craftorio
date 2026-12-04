// proto/2: packages/engine/domains/releases/release-overview.js, the data of the redesigned Releases
// screen built from releases:list, the project, its roadmap and the code between the tags.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOverview, bumpVersion, durationText, flowOf, issueFacts } = require('../domains/releases/release-overview');

const L = (...n) => n.map((name) => ({ name }));
const NOW = Date.parse('2026-12-04T00:00:00.000Z');

function list() {
  return {
    projectId: 'craftorio',
    run: null,
    candidates: [],
    next: {
      since: '2026-12-03T19:37:55.766Z', commits: 41, cost: 83.83, generated: true, notes: '# Next release',
      issues: [
        { number: 253, title: 'Roadmap block', labels: L('bug', 'complexity:2', 'impact:2', 'area:engine') },
        { number: 267, title: 'Project Settings', labels: L('enhancement', 'complexity:4', 'impact:4', 'area:renderer') },
        { number: 300, title: 'No run yet', labels: L('bug') },
      ],
      runs: [
        { runId: 'r1', title: '#267 Project Settings', cost: 44.336 },
        { runId: 'r2', title: '#253 Roadmap block', cost: 11.78 },
      ],
    },
    releases: [
      { version: '1.6.0', tag: 'v1.6.0', date: '2026-12-03T19:37:55.766Z', commit: 'a76b48aa', issues: [], runs: ['x'], cost: 0.03,
        tests: { unit: { status: 'pass', passed: 18208, failed: 0 }, e2e: { status: 'pass', passed: 676, failed: 0 } }, notes: '# 1.6.0' },
      { version: '1.5.0', tag: 'v1.5.0', date: '2026-12-03T16:39:18.344Z', commit: '39049b81', runs: ['a', 'b'], cost: 3055.79,
        issues: [{ number: 1, labels: L('bug', 'area:engine') }, { number: 2, labels: L('enhancement', 'area:engine') }, { number: 3, labels: L('security') }],
        tests: { unit: { passed: 18195, failed: 0 }, e2e: { passed: 675, failed: 1 } }, notes: '# 1.5.0' },
      { version: 'other-1', tag: 'other-1', product: 'docs', date: '2026-12-03T20:00:00.000Z', issues: [] },
    ],
  };
}

test('flowOf reads the release workflow variant the wizard saved, milestone by default', () => {
  assert.equal(flowOf({ workflows: [{ name: 'release', variant: 'rc-stable' }] }), 'rc_stable');
  assert.equal(flowOf({ workflows: [{ name: 'release', variant: 'per-merge' }] }), 'per_merge');
  assert.equal(flowOf({ workflows: [{ name: 'feature', variant: 'local-e2e' }] }), 'milestone');
  assert.equal(flowOf(null), 'milestone');
});

test('issueFacts reads kind, area, complexity and impact from the labels', () => {
  assert.deepEqual(issueFacts({ labels: L('bug', 'area:engine', 'complexity:2', 'impact:3') }), { kind: 'bug', area: 'engine', complexity: 2, impact: 3 });
  assert.equal(issueFacts({ labels: L('Breaking change', 'enhancement') }).kind, 'breaking');
  assert.deepEqual(issueFacts({}), { kind: 'other', area: null, complexity: null, impact: null });
});

test('bumpVersion and durationText', () => {
  assert.equal(bumpVersion('1.6.0', 'patch'), '1.6.1');
  assert.equal(bumpVersion('v1.6', 'minor'), 'v1.7.0');
  assert.equal(bumpVersion('2.3.4', 'major'), '3.0.0');
  assert.equal(bumpVersion('Sprint 12', 'patch'), '');
  assert.equal(durationText(45 * 60000), '45min');
  assert.equal(durationText((4 * 60 + 16) * 60000), '4h 16min');
  assert.equal(durationText(74 * 3600000), '3d 2h');
});

test('the next release: issues with their facts and run cost, the version and its reason, the readiness', () => {
  const o = buildOverview({ list: list(), project: {}, now: NOW });
  assert.equal(o.mock, false);
  assert.equal(o.flow, 'milestone');
  assert.deepEqual(o.next.issues.map((i) => [i.number, i.kind, i.area, i.cost]), [[253, 'bug', 'engine', 11.78], [267, 'enhancement', 'renderer', 44.34], [300, 'bug', null, null]]);
  const { reason, ...version } = o.next.version;
  assert.deepEqual(version, {
    suggested: '1.7.0', bump: 'minor', last: '1.6.0', counts: { breaking: 0, enhancement: 1, bug: 2 }, decidedBy: [267],
    alternatives: [{ version: '1.6.1', bump: 'patch' }, { version: '1.7.0', bump: 'minor' }, { version: '2.0.0', bump: 'major' }],
  });
  assert.equal(reason.key, 'release_version.reason_minor');
  assert.deepEqual(o.next.readiness.map((r) => [r.id, r.ok]), [['runs_done', false], ['notes_generated', false], ['suites_pending', false], ['commits_unpushed', false]]);
  assert.deepEqual(o.next.readiness[0].params, { done: 2, total: 3 });
});

test('shipped releases: the main product only, newest first, kinds, areas, tests and code', () => {
  const o = buildOverview({ list: list(), now: NOW, code: { 'v1.6.0': { commits: 7, files: 48, added: 913, removed: 151, folders: [] } } });
  assert.deepEqual(o.releases.map((r) => [r.id, !!r.latest]), [['v1.6.0', true], ['v1.5.0', false]]);
  assert.deepEqual(o.stable, { version: '1.6.0', date: '2026-12-03T19:37:55.766Z' });
  const r = o.releases[1];
  assert.deepEqual(r.kinds, { bug: 1, enhancement: 1, security: 1 });
  assert.deepEqual(r.issueList.map((i) => [i.number, i.kind]), [[1, 'bug'], [2, 'enhancement'], [3, 'security']]);
  assert.equal(r.name, '1.5.0');
  assert.deepEqual(r.areas, [{ name: 'engine', count: 2 }]);
  assert.deepEqual(r.tests, { unit: { passed: 18195, failed: 0 }, e2e: { passed: 675, failed: 1 } });
  assert.equal(o.releases[0].code.commits, 7);
  assert.equal(r.code, null);
});

test('indicators: since the last release, the queue, the cost, the tests and the interval', () => {
  const k = Object.fromEntries(buildOverview({ list: list(), now: NOW }).kpis.map((x) => [x.id, x]));
  assert.equal(k.since_last.value, '4h 22min');
  assert.deepEqual(k.queued.hintParams, { count: 41 });
  assert.deepEqual(k.cost.hintParams, { perIssue: 27.94, count: 2 });
  assert.equal(k.tests.value, 18884);
  assert.equal(k.tests.hintParams.delta, 14);
  assert.equal(k.interval.value, '2h 58min');
});

test('flows: the roadmap release waiting, the candidates; nothing invented for the train or per-merge', () => {
  const roadmap = { stages: [
    { kind: 'release', name: 'v1.6', status: 'shipped' },
    { id: 's1', items: [{ number: 1, title: 'a', status: 'done' }, { number: 2, title: 'b', status: 'running' }, { number: 3, title: 'c', status: 'skipped' }] },
    { id: 's2', items: [{ number: 4, title: 'd', status: 'planned' }] },
    { kind: 'release', name: 'v1.7', status: 'planned' },
    { id: 's3', items: [{ number: 5, status: 'planned' }] },
  ] };
  const l = list();
  l.candidates = [{ tag: 'v1.7.0-rc.2', issues: [{ number: 267 }], held: false }, { tag: 'v1.7.0-rc.1', issues: [{ number: 253 }], held: true }];
  const f = buildOverview({ list: l, roadmap, now: NOW }).flows;
  assert.deepEqual({ name: f.milestone.name, done: f.milestone.done, running: f.milestone.running, waiting: f.milestone.waiting }, { name: 'v1.7', done: 1, running: 1, waiting: 1 });
  assert.deepEqual(f.milestone.remaining.map((x) => [x.number, x.state]), [[2, 'running'], [4, 'backlog']]);
  assert.deepEqual(f.rc_stable.candidates.map((c) => [c.tag, c.newest, c.held, c.issues]), [['v1.7.0-rc.2', true, false, [267]], ['v1.7.0-rc.1', false, true, [253]]]);
  assert.equal(f.train.departure, null);
  assert.equal(f.per_merge.current, null);
  assert.equal(buildOverview({ list: list(), roadmap: { stages: [] }, now: NOW }).flows.milestone, null);
});

test('a project with nothing shipped yet', () => {
  const o = buildOverview({ list: { projectId: 'p', releases: [], next: { issues: [], runs: [], commits: 0, cost: 0, notes: '', generated: true }, candidates: [] }, now: NOW });
  assert.equal(o.stable, null);
  assert.equal(o.next.version.bump, 'first');
  assert.equal(o.next.version.suggested, '1.0.0');
  assert.deepEqual(o.next.version.alternatives, []);
  assert.equal(o.kpis[0].value, null);
});
