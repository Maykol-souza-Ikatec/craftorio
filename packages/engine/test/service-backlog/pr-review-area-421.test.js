// #421 the PR review service area (packages/engine/service/areas/pr-review.js) with a mocked ctx: prReviewOf gives the
// PRs screen the record a project's state file holds (null for an unknown PR), and the watcher never reads the
// platform nor starts a run under CRAFTORIO_SIMULATION_ONLY=1.
// Seams: the area's prReviewOf / watchPrReviews / stopPrReviews, the state file it reads, the timers (mocked).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const workspace = require('../../domains/workspace/workspace');
const loadArea = () => require('../../service/areas/pr-review');

const URL = 'https://github.com/acme/app/pull/7';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-review-area-421-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ws = workspace.setupWorkspace(path.join(dir, 'ws'), { persist: false });
  fs.writeFileSync(path.join(ws.projects, 'acme-app.json'), JSON.stringify({ name: 'acme-app', folder: path.join(dir, 'repo'), repo: 'https://github.com/acme/app', prReview: { enabled: true } }));
  const started = [];
  const ctx = { ws, startWorkflowRun: async (a) => { started.push(a); return null; }, budgetBlock: () => null, slotProblem: () => '' };
  return { ws, ctx, started, area: loadArea()(ctx) };
}

test('prReviewOf: the record of the state file, null for a PR with no review (#421)', (t) => {
  const { ws, area } = setup(t);
  assert.equal(area.prReviewOf(URL), null);
  fs.mkdirSync(path.join(ws.backlog, 'pr-review'), { recursive: true });
  const record = { status: 'approved', score: 86, threshold: 80, costUsd: 0.4, budgetUsd: 2, runId: 'r1', head: 'abc', posted: true };
  fs.writeFileSync(path.join(ws.backlog, 'pr-review', 'acme-app.json'), JSON.stringify({ memory: { [URL]: 'abc' }, reviews: { [URL]: record } }));
  const again = loadArea()({ ws }); // a fresh area: no cached index
  assert.deepEqual(again.prReviewOf(URL), { status: 'approved', score: 86, threshold: 80, costUsd: 0.4, budgetUsd: 2, runId: 'r1' });
  assert.equal(again.prReviewOf('https://github.com/acme/app/pull/8'), null);
  assert.equal(again.prReviewOf(''), null);
});

test('watchPrReviews: nothing polls nor starts under CRAFTORIO_SIMULATION_ONLY=1 (#421)', async (t) => {
  const before = process.env.CRAFTORIO_SIMULATION_ONLY;
  process.env.CRAFTORIO_SIMULATION_ONLY = '1';
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_SIMULATION_ONLY; else process.env.CRAFTORIO_SIMULATION_ONLY = before; });
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { area, started } = setup(t);
  area.watchPrReviews();
  t.mock.timers.tick(10 * 60 * 1000);
  await new Promise((r) => setImmediate(r));
  area.stopPrReviews();
  assert.deepEqual(started, []);
});
