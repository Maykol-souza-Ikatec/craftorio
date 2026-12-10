// #270: packages/engine/domains/releases/release-overview.js, the data of the Releases
// screen built from releases:list, the project, its roadmap and the code between the tags.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOverview, bumpVersion, durationText, flowOf, issueFacts } = require('../../domains/releases/release-overview');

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
  assert.equal(o.flow, 'milestone');
  assert.deepEqual(o.next.issues.map((i) => [i.number, i.kind, i.area, i.cost]), [[253, 'bug', 'engine', 11.78], [267, 'enhancement', 'renderer', 44.34], [300, 'bug', null, null]]);
  const { reason, ...version } = o.next.version;
  assert.deepEqual(version, {
    suggested: '1.7.0', bump: 'minor', last: '1.6.0', named: null, counts: { breaking: 0, enhancement: 1, bug: 2 }, decidedBy: [267],
    alternatives: [{ version: '1.6.1', bump: 'patch' }, { version: '1.7.0', bump: 'minor' }, { version: '2.0.0', bump: 'major' }],
  });
  assert.equal(reason.key, 'release_version.reason_minor');
  assert.deepEqual(o.next.readiness.map((r) => [r.id, r.ok]), [['runs_done', false], ['notes_generated', false], ['suites_pending', false], ['commits_unpushed', false]]);
  assert.deepEqual(o.next.readiness[0].params, { done: 2, total: 3 });
});

test('shipped releases: newest first, another product never the latest (#46), kinds, areas, tests and code', () => {
  const o = buildOverview({ list: list(), now: NOW, code: { 'v1.6.0': { commits: 7, files: 48, added: 913, removed: 151, folders: [] } } });
  assert.deepEqual(o.releases.map((r) => [r.id, !!r.latest, r.product]), [['v1.6.0', true, null], ['v1.5.0', false, null], ['other-1', false, 'docs']]);
  assert.deepEqual(o.stable, { version: '1.6.0', date: '2026-12-03T19:37:55.766Z' });
  const r = o.releases[1];
  assert.deepEqual(r.kinds, { bug: 1, enhancement: 1, security: 1 });
  assert.deepEqual(r.issueList.map((i) => [i.number, i.kind]), [[1, 'bug'], [2, 'enhancement'], [3, 'security']]);
  assert.equal(r.name, '1.5.0');
  assert.deepEqual(r.areas, [{ name: 'engine', count: 2 }]);
  assert.deepEqual(r.tests, { unit: { passed: 18195, failed: 0, status: 'pass' }, e2e: { passed: 675, failed: 1, status: 'fail' } });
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

// ---- the code review's cases (#270) ------------------------------------------------------------
const { codeStatsOf, readCodeBetweenTags } = require('../../domains/releases/release-overview');
const { validateSchema } = require('@craftorio/shared/json-schema');
const releasesDomain = require('../../domains/releases/releases');

test('versions recorded with a leading "v" keep one, and the roadmap cut line names the release', () => {
  const l = list();
  l.releases[0].version = 'v1.6.0';
  l.next.version = 'v2.0.0';
  const v = buildOverview({ list: l, now: NOW }).next.version;
  assert.equal(v.suggested, 'v1.7.0');
  assert.deepEqual(v.alternatives.map((a) => a.version), ['v1.6.1', 'v1.7.0', 'v2.0.0']);
  assert.equal(v.named, 'v2.0.0');
  const l2 = list();
  l2.line = { name: 'Sprint 12' };
  assert.equal(buildOverview({ list: l2, now: NOW }).next.version.named, 'Sprint 12');
  assert.equal(buildOverview({ list: list(), now: NOW }).next.version.named, null);
});

test('a suite recorded as failed without counts is a failure, not a green pass', () => {
  const l = list();
  l.releases[0].tests = { unit: 'fail', e2e: { status: 'fail' } };
  const o = buildOverview({ list: l, now: NOW });
  assert.deepEqual(o.releases[0].tests, { unit: { passed: null, failed: 0, status: 'fail' }, e2e: { passed: null, failed: 0, status: 'fail' } });
  assert.equal(o.releases[1].tests.e2e.status, 'fail');
  assert.equal(o.releases[1].tests.unit.status, 'pass');
  const l3 = list();
  l3.releases[0].tests = { unit: { status: 'broken' }, e2e: 'not_run' };
  const k = buildOverview({ list: l3, now: NOW });
  assert.deepEqual([k.releases[0].tests.unit.status, k.releases[0].tests.e2e.status], ['broken', 'not_run']);
});

test("a run's cost goes to the issues it worked on, shared, not to the first #N of its title", () => {
  const l = list();
  l.next.runs = [{ runId: 'r1', title: 'Fix regression of #9 for #253', cost: 10, issues: [253, 267] }, { runId: 'r2', title: '#300 older engine', cost: 3 }];
  const o = buildOverview({ list: l, now: NOW });
  assert.deepEqual(o.next.issues.map((i) => [i.number, i.cost]), [[253, 5], [267, 5], [300, 3]]);
  assert.deepEqual(o.next.runs.map((r) => [r.runId, r.issues]), [['r1', [253, 267]], ['r2', [300]]]);
  assert.deepEqual(o.next.readiness[0].params, { done: 3, total: 3 });
});

test("nextRelease's runs carry the issues they worked on", () => {
  const n = releasesDomain.nextRelease({ runs: [{ runId: 'r', status: 'success', localMerge: { commit: 'c' }, issues: [{ number: 5, title: 'x' }], costUsd: 1, startedAt: '2026-12-01T00:00:00Z' }] });
  assert.deepEqual(n.runs[0].issues, [5]);
});

test('releases of the last 24 hours, and dates that do not parse', () => {
  const l = list();
  l.releases[0].date = new Date(NOW - 23 * 3600e3).toISOString();
  l.releases[1].date = new Date(NOW - 25 * 3600e3).toISOString();
  assert.equal(buildOverview({ list: l, now: NOW }).flows.per_merge.stats.today, 1);
  assert.equal(durationText(NaN), null);
  const bad = list();
  bad.releases[0].date = 'not a date';
  assert.equal(buildOverview({ list: bad, now: NOW }).kpis[0].value, null);
});

test('codeStatsOf reads git rev-list, shortstat and dirstat', () => {
  assert.deepEqual(codeStatsOf({ count: '7\n', stat: ' 48 files changed, 913 insertions(+), 151 deletions(-)', dirs: '   6.2% .changeset/\n  14.5% packages/engine/\n   8.3% apps/' }), {
    commits: 7, files: 48, added: 913, removed: 151,
    folders: [{ path: 'packages/engine', share: 14.5 }, { path: 'apps', share: 8.3 }, { path: '.changeset', share: 6.2 }],
  });
  assert.deepEqual(codeStatsOf({ count: '1', stat: ' 1 file changed, 1 insertion(+)', dirs: '' }), { commits: 1, files: 1, added: 1, removed: 0, folders: [] });
});

test('readCodeBetweenTags passes tags as refs/tags/<tag> and leaves out a tag git does not know', async () => {
  const calls = [];
  const git = async (args) => {
    calls.push(args);
    if (args.some((a) => a.includes('v0.9'))) throw new Error('unknown revision');
    return args[0] === 'rev-list' ? '3' : args[1] === '--shortstat' ? ' 2 files changed, 5 insertions(+)' : '';
  };
  const shipped = [{ tag: '-v1.1' }, { tag: 'v1.0' }, { tag: 'v0.9' }];
  const out = await readCodeBetweenTags('/repo', shipped, git);
  assert.deepEqual(Object.keys(out), ['-v1.1']);
  assert.equal(out['-v1.1'].commits, 3);
  for (const args of calls) assert.ok(args.slice(1).every((a) => !a.startsWith('-') || a.startsWith('--count') || a.startsWith('--shortstat') || a.startsWith('--dirstat')), args.join(' '));
  assert.ok(calls.some((a) => a.includes('refs/tags/v1.0..refs/tags/-v1.1')));
});

test("buildOverview's result fits the releases:overview channel schema, with and without a project", () => {
  const entry = require('../../service/channels/releases')({}).find((e) => e.channel === 'releases:overview');
  for (const value of [buildOverview({ list: list(), now: NOW }), buildOverview({ list: { projectId: null, releases: [], next: null, candidates: [] } })]) {
    assert.deepEqual(validateSchema(value, entry.schema.result), []);
  }
});

// the "Ready to ship?" panel follows the release run (its steps as releases:list's run gives them)
const readyOf = (run) => {
  const o = buildOverview({ list: { ...list(), run }, now: NOW });
  return Object.fromEntries(o.next.readiness.map((r) => [r.id, r]));
};

test('#270 readiness: a release run checking gives its suites one by one, with their counts, and a link to the run', () => {
  const r = readyOf({ runId: 'rel', waiting: false, gate: null, steps: {
    notes: { state: 'done', result: 'written' },
    unit: { state: 'done', result: 'pass', passed: 812, failed: 0 },
    e2e: { state: 'running' },
  } });
  assert.deepEqual(r.suites_running, { id: 'suites_running', ok: false, runId: 'rel', suites: { unit: { state: 'pass', passed: 812, failed: 0 }, e2e: { state: 'running' } } });
  assert.equal(r.notes_run.ok, false, 'the run\'s notes, reviewed at its Ship gate');
  assert.equal(r.notes_generated, undefined, 'not the screen\'s own draft any more');
  assert.equal(r.commits_unpushed.ok, false, 'the commits stay until the push');
});

test('#270 readiness: before the run reaches a suite it waits; a failed one says so; notes not written yet keep the draft', () => {
  const r = readyOf({ runId: 'rel', waiting: false, gate: null, steps: { notes: { state: 'running' }, unit: { state: 'failed', result: 'fail', passed: 800, failed: 12 }, e2e: { state: 'pending' } } });
  assert.deepEqual(r.suites_running.suites, { unit: { state: 'fail', passed: 800, failed: 12 }, e2e: { state: 'pending' } });
  assert.ok(r.notes_generated, 'the notes are not the run\'s yet');
  const skipped = readyOf({ runId: 'rel', steps: { notes: { state: 'done', result: 'skipped' }, unit: { state: 'running' }, e2e: { state: 'pending' } } });
  assert.ok(skipped.notes_generated, 'a run that wrote no notes (no product) keeps the screen\'s draft');
});

test('#270 readiness: at the Ship gate the suites item is green and the run\'s notes are to review there; another gate is not Ship', () => {
  const steps = { notes: { state: 'done', result: 'written' }, unit: { state: 'done', result: 'pass' }, e2e: { state: 'done', result: 'pass' } };
  const ship = readyOf({ runId: 'rel', waiting: true, gate: 'ship', steps });
  assert.deepEqual([ship.suites_waiting_ship.ok, ship.suites_waiting_ship.runId], [true, 'rel']);
  assert.equal(ship.notes_run.ok, true);
  const regression = readyOf({ runId: 'rel', waiting: true, gate: 'regression_failed', steps });
  assert.equal(regression.suites_waiting_ship, undefined, 'a regression not fixed is not the Ship gate');
  assert.equal(regression.suites_running.ok, false);
  assert.equal(readyOf({ runId: 'rel', waiting: true }).suites_waiting_ship.ok, true, 'an engine that does not say which gate meant Ship');
  assert.equal(readyOf({ runId: 'rel', waiting: false }).suites_running.suites, undefined, 'an engine without the run\'s steps: no per-suite detail');
});
