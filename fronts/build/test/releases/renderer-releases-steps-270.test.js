// #270 the steps bar of the Releases screen (fronts/build/views/releases/releases.js) follows the release run
// (releases:overview's run: { runId, waiting, gate }, gate the step id of the gate it waits at): in the milestone
// flow no run is "Version and notes", a running one "Checks", one waiting at its Ship gate "Ship"; a gate of the
// checks (a regression not fixed) stays on Checks, a failed push after Ship stays on Ship; an engine that does not
// say which gate meant Ship. The other flows map the run the same way. The current step links to the run.
// The page is the real one (test/renderer-app-harness.js); its data ./releases-overview-stub.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../roadmap-status-helpers');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { overviewOf } = require('../releases-overview-stub');

const LIST = {
  projectId: 'p1',
  releases: [{ version: 'v1.6.0', tag: 'v1.6.0', date: '2026-11-20T10:00:00.000Z', issues: [], runs: 1, cost: 1, status: 'shipped' }],
  next: { issues: [{ number: 15, title: 'Refund a failed payment' }], commits: 2, runs: 1, notes: '' },
  line: { name: '1.7.0' },
  stable: { version: 'v1.7.0', bump: 'minor' },
};
const RUNNING = { runId: 'run-rel', mock: false, waiting: false, gate: null };
const AT = (gate) => ({ runId: 'run-rel', mock: false, waiting: true, gate });

async function steps({ flow = 'milestone', run = null, candidates = [] } = {}) {
  const list = { ...LIST, run, candidates };
  const api = { listReleases: async () => list, releasesOverview: async () => ({ ...overviewOf(list), flow }) };
  const app = loadApp({ api });
  await app.boot();
  app.sandbox.CurrentProject.get = () => 'p1';
  app.run("showView('releases')");
  await app.settle(20);
  const html = String(app.el('#rel-body').innerHTML || '');
  const classes = (e) => String(e.attrs.class || '').split(/\s+/);
  const now = H.findAll(html, (e) => classes(e).includes('rl-step') && classes(e).includes('rl-now'));
  assert.equal(now.length, 1, 'one current step');
  const runLinks = H.findAll(html, (e) => classes(e).includes('rl-step-run'));
  return { now: now[0].attrs['data-step'], runLink: runLinks[0]?.attrs['data-rl-arg'] || null };
}

test('#270 milestone: no release run is "Version and notes", with no run link', async () => {
  assert.deepEqual(await steps(), { now: 'version_notes', runLink: null });
});

test('#270 milestone: a release run checking is "Checks", linked to the run', async () => {
  assert.deepEqual(await steps({ run: RUNNING }), { now: 'checks', runLink: 'run-rel' });
});

test('#270 milestone: a release run waiting at its Ship gate is "Ship"', async () => {
  assert.equal((await steps({ run: AT('ship') })).now, 'ship');
});

test('#270 milestone: a gate of the checks stays on "Checks"; a failed push after Ship stays on "Ship"', async () => {
  assert.equal((await steps({ run: AT('regression_failed') })).now, 'checks');
  assert.equal((await steps({ run: AT('suite_blocked') })).now, 'checks');
  assert.equal((await steps({ run: AT('ship_failed') })).now, 'ship');
  assert.equal((await steps({ run: AT('release_ci_failed') })).now, 'ship');
});

test('#270 an engine that does not say which gate (waiting, no gate) meant the Ship gate', async () => {
  assert.equal((await steps({ run: { runId: 'run-rel', waiting: true } })).now, 'ship');
});

test('#270 per merge: merge, checks, tag and notes at Ship, push after Ship', async () => {
  assert.equal((await steps({ flow: 'per_merge' })).now, 'merge');
  assert.equal((await steps({ flow: 'per_merge', run: RUNNING })).now, 'checks');
  assert.equal((await steps({ flow: 'per_merge', run: AT('ship') })).now, 'tag_notes');
  assert.equal((await steps({ flow: 'per_merge', run: AT('ship_failed') })).now, 'push');
});

test('#270 train: boarding, checks, departure at Ship', async () => {
  assert.equal((await steps({ flow: 'train' })).now, 'boarding');
  assert.equal((await steps({ flow: 'train', run: RUNNING })).now, 'checks');
  assert.equal((await steps({ flow: 'train', run: AT('ship') })).now, 'departure');
});

test('#270 rc → stable: merge, the candidate building while a run goes, the night train with candidates waiting', async () => {
  const candidates = [{ tag: 'v1.7.0-rc.1', commit: 'c1c1c1c1', date: '2026-12-01T10:00:00.000Z', runId: 'run-b', issues: [], held: false }];
  assert.equal((await steps({ flow: 'rc_stable' })).now, 'merge');
  assert.equal((await steps({ flow: 'rc_stable', run: RUNNING })).now, 'rc_built');
  assert.equal((await steps({ flow: 'rc_stable', run: AT('ship') })).now, 'rc_built');
  assert.equal((await steps({ flow: 'rc_stable', candidates })).now, 'night_train');
});

// "Ready to ship?" follows the run too: its suites one by one with their counts, its notes, green at Ship
async function readyText(run) {
  const list = { ...LIST, next: { ...LIST.next, generated: true, notes: '## Draft' }, run, candidates: [] };
  const app = loadApp({ api: { listReleases: async () => list, releasesOverview: async () => overviewOf(list) } });
  await app.boot();
  app.sandbox.CurrentProject.get = () => 'p1';
  app.run("showView('releases')");
  await app.settle(20);
  const html = String(app.el('#rel-body').innerHTML || '');
  const suites = H.findAll(html, (e) => e.attrs['data-testid'] === 'rl-ready-suites')[0];
  return { html, suites: suites ? String(suites.inner || suites.text || '') : null };
}

test('#270 "Ready to ship?" gives the run\'s suites one by one with their counts, and the run\'s notes', async () => {
  const { html } = await readyText({ ...RUNNING, steps: {
    notes: { state: 'done', result: 'written' }, unit: { state: 'done', result: 'pass', passed: 812, failed: 0 }, e2e: { state: 'running' },
  } });
  assert.match(html, /Unit: passed \(812 passed, 0 failed\) · E2E: running/);
  assert.match(html, /Notes written by the release run/);
  assert.doesNotMatch(html, /review them before Ship/);
});

test('#270 "Ready to ship?" at the Ship gate: the checks are done and Ship waits for you', async () => {
  const { html } = await readyText({ ...AT('ship'), steps: {
    notes: { state: 'done', result: 'written' }, unit: { state: 'done', result: 'pass' }, e2e: { state: 'done', result: 'pass' },
  } });
  assert.match(html, /Checks done: Ship waits for you/);
  assert.match(html, /Waiting for your Ship/);
});
