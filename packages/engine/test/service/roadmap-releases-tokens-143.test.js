// #143: the releases the Roadmap draws carry their costs in tokens too (packages/engine/service/areas/releases.js
// roadmapReleases): runTokens (the release run's input + output, cache left out) and costTokens (the
// shipped release's runs summed; a run missing from the list is skipped; null when none is known).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const area = require('../../service/areas/releases');

function setup(t, history) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-rel143-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ws = { releases: path.join(root, 'releases'), backlog: path.join(root, 'backlog'), runs: path.join(root, 'runs'), projects: path.join(root, 'projects') };
  for (const d of Object.values(ws)) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(ws.releases, 'p1.json'), JSON.stringify(history));
  return area({ ws, active: new Map() });
}
const project = { id: 'p1', name: 'demo', folder: '.' };
const relRun = (runId, extra) => ({ runId, file: 'release.yaml', status: 'success', startedAt: '2026-10-05T13:10:00Z', durationMs: 3e6, costUsd: 2.46, mock: false, ...extra });
const shippedHistory = (runs) => ({ releases: [{ version: '1.0.0', tag: '1.0.0', date: '2026-10-05T14:14:00Z', runs, issues: [{ number: 1 }], cost: 9, status: 'shipped' }] });

test('roadmapReleases: a shipped release sums its runs\' tokens (input + output, cache apart) and its release run\'s own', (t) => {
  const svc = setup(t, shippedHistory(['r1', 'rel-1']));
  const list = [
    { runId: 'r1', file: 'software-development.yaml', status: 'success', tokens: { input: 700000, output: 100000, cache_read: 5000000, cache_write: 1000 } },
    relRun('rel-1', { tokens: { input: 150000, output: 50000, cache_read: 900000 } }),
  ];
  const [rel] = svc.roadmapReleases(project, list).releases;
  assert.equal(rel.status, 'shipped');
  assert.equal(rel.runTokens, 200000);
  assert.equal(rel.costTokens, 1000000);
  assert.equal(rel.runCost, 2.46);
});

test('roadmapReleases: a run missing from the list is left out of costTokens; none known is null', (t) => {
  const svc = setup(t, shippedHistory(['r1', 'gone', 'rel-1']));
  const list = [
    { runId: 'r1', file: 'software-development.yaml', status: 'success', tokens: { input: 30000, output: 10000 } },
    relRun('rel-1'),
  ];
  const [rel] = svc.roadmapReleases(project, list).releases;
  assert.equal(rel.costTokens, 40000);
  assert.equal(rel.runTokens, null);

  const none = setup(t, shippedHistory(['gone-1', 'gone-2'])).roadmapReleases(project, []).releases[0];
  assert.equal(none.costTokens, null);
  assert.equal(none.runTokens === undefined || none.runTokens === null, true);
});

test('roadmapReleases: a simulated release run keeps its mock flag and its token figure (the screen draws it as 0)', (t) => {
  const svc = setup(t, shippedHistory(['rel-sim']));
  const [rel] = svc.roadmapReleases(project, [relRun('rel-sim', { mock: true, costUsd: 0, tokens: { input: 1200, output: 300 } })]).releases;
  assert.equal(rel.mock, true);
  assert.equal(rel.runTokens, 1500);
});

test('roadmapReleases: a pending release run (not shipped yet) carries runTokens', (t) => {
  const svc = setup(t, shippedHistory(['rel-1']));
  const list = [
    relRun('rel-1', { tokens: { input: 1, output: 1 } }),
    relRun('rel-2', { status: 'running', startedAt: '2026-10-06T10:00:00Z', inputs: { version: '1.1.0' }, tokens: { input: 8000, output: 1200, cache_read: 99999 } }),
  ];
  const pending = svc.roadmapReleases(project, list).releases.find((r) => r.version === '1.1.0');
  assert.ok(pending, 'the 1.1.0 release run is listed');
  assert.equal(pending.runTokens, 9200);
});
