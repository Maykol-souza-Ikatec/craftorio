// #180 (step 8 of #172): scripts/module-metrics.js on a fixture graph and a fixture events.jsonl.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const metrics = require('../scripts/module-metrics');

const tmp = (t) => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'module-metrics-180-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};
const put = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};

test('#180 quantile: median, p75 and p90 by interpolation', () => {
  assert.equal(metrics.quantile([], 0.5), null);
  assert.equal(metrics.quantile([5], 0.9), 5);
  assert.equal(metrics.quantile([4, 1, 3, 2], 0.5), 2.5);
  assert.equal(metrics.quantile([1, 2, 3, 4, 5], 0.75), 4);
});

test('#180 the graph numbers of a fixture: modules, pairs, violations, folder cycles, tests reaching', (t) => {
  const root = tmp(t);
  put(root, 'package.json', JSON.stringify({ name: 'fixture', private: true, workspaces: ['packages/*'] }));
  put(root, 'packages/engine/package.json', JSON.stringify({ name: '@craftorio/engine', version: '1.0.0' }));
  put(root, 'packages/shared/package.json', JSON.stringify({ name: '@craftorio/shared', version: '1.0.0' }));
  put(root, 'packages/shared/util.js', 'module.exports = {};\n');
  // alpha -> beta -> alpha: a cycle between two folders; beta requires the engine area (a violation: domains may not)
  put(root, 'packages/engine/domains/alpha/index.js', "// @ts-check\nmodule.exports = require('../beta/b');\n");
  put(root, 'packages/engine/domains/beta/b.js', "require('../alpha/index');\nrequire('@craftorio/shared/util');\nrequire('../../service/svc');\n");
  put(root, 'packages/engine/service/svc.js', 'module.exports = 1;\n');
  put(root, 'packages/engine/test/alpha.test.js', "require('../domains/alpha/index');\n");
  put(root, 'packages/engine/test/beta.test.js', "require('../domains/beta/b');\n");
  put(root, 'packages/engine/test/slow/beta-slow.test.js', "require('../../domains/beta/b');\n");
  execFileSync('git', ['init', '-q'], { cwd: root });

  const g = metrics.graphMetrics(root);
  assert.deepEqual(Object.keys(g.modules).sort(), ['alpha', 'beta', 'service', 'shared']);
  assert.equal(g.requires, 4);
  assert.equal(g.requiresBetween, 4, 'every require crosses two modules');
  assert.equal(g.linkedPairs, 3, 'alpha-beta, beta-shared, beta-service');
  assert.equal(g.violations, 1, 'a domain requiring the service');
  assert.equal(g.folderCycles.length, 1);
  assert.equal(g.modules.alpha.checked, 1);
  assert.deepEqual(g.tsCheck, { checked: 1, total: 3 });
  assert.equal(g.testsReaching.tests, 2, 'the slow test is left out');
  assert.equal(g.testsReaching.median, 2, 'both fast tests reach every domain file');
});

const at = (min) => new Date(Date.UTC(2026, 10, 26, 10, min)).toISOString();
const usage = (input, cache) => ({ input, output: 5, cache_read: cache, cache_write: 0 });

function runEvents({ status = 'success', project = 'p1', start = 0 } = {}) {
  return [
    { ts: at(start), type: 'workflow.started', project_id: project },
    { ts: at(start), type: 'step.started', step_id: 'develop', visit: 1, step_type: 'agent', agent: 'developer' },
    { ts: at(start + 5), type: 'session.message_received', step_id: 'develop', usage: usage(100, 900) },
    { ts: at(start + 10), type: 'step.finished', step_id: 'develop', visit: 1, duration_ms: 10 * 6e4 },
    { ts: at(start + 10), type: 'step.started', step_id: 'suite', visit: 1, step_type: 'suite' },
    {
      ts: at(start + 20), type: 'step.finished', step_id: 'suite', visit: 1, duration_ms: 10 * 6e4,
      output: { kind: 'suite', status: 'fail', duration_ms: 400e3, e2e_ms: 50e3, in_change: 1, outside_change: 3, selection: { files: ['packages/engine/test/a.test.js', 'packages/engine/test/b.test.js', 'packages/ui-kit/test/c.test.js'] } },
    },
    { ts: at(start + 20), type: 'approval.requested', approval_id: 'a', step_id: 'approve' },
    { ts: at(start + 40), type: 'approval.resolved', approval_id: 'a', step_id: 'approve', approved: true },
    { ts: at(start + 50), type: 'workflow.finished', status, summary: { cost_usd: 10 } },
  ];
}

test('#180 one run from its events: working time without gate waits, suite, E2E, tokens', () => {
  const r = metrics.runFromEvents(runEvents());
  assert.equal(r.durationMs, 50 * 6e4);
  assert.equal(r.workingMs, 30 * 6e4, '20 minutes of gate wait are out');
  assert.equal(r.suiteWallMs, 10 * 6e4);
  assert.equal(r.suiteExecMs, 400e3);
  assert.equal(r.e2eMs, 50e3);
  assert.equal(r.engineFilesSelected, 2);
  assert.deepEqual([r.inChange, r.outside], [1, 3]);
  assert.deepEqual(r.tokens, { develop: 1000 });
  assert.equal(metrics.runFromEvents(runEvents({ status: 'failed' })), null, 'only successful runs');
});

test('#180 the runs of a workspace: medians, share, period and project filters, escaped per week', (t) => {
  const ws = tmp(t);
  const write = (id, events) => put(ws, `runs/${id}/events.jsonl`, `${events.map((e) => JSON.stringify(e)).join('\n')}\n`);
  write('r1', runEvents({ start: 0 }));
  write('r2', runEvents({ start: 100 }));
  write('r3', runEvents({ status: 'failed' }));
  write('r4', runEvents({ project: 'other' }));
  put(ws, 'runs/empty/notes.txt', 'no events');
  const all = metrics.runMetrics(ws, { project: 'p1' });
  assert.equal(all.runs, 2);
  assert.equal(all.medians.costUsd, 10);
  assert.equal(all.medians.durationMin, 50);
  assert.equal(all.medians.suiteWallS, 600);
  assert.equal(all.medians.suiteExecS, 400);
  assert.equal(all.medians.e2eS, 50);
  assert.equal(all.medians.engineFilesSelected, 2);
  assert.equal(all.suiteShare, 33.3, '1,200 s of suite in 3,600 s of working time');
  assert.deepEqual(all.outside, { outside: 6, classed: 8 });
  assert.deepEqual(all.tokens, { develop: { runs: 2, median: 1000 } });
  assert.equal(metrics.runMetrics(ws, { since: '2026-11-27' }).runs, 0, 'before the period');
  assert.equal(metrics.runMetrics(ws, { since: '2026-11-26', until: '2026-11-26' }).runs, 3, 'the whole last day');

  put(ws, 'backlog/base-health/p1.json', JSON.stringify({ failures: [{ test: 'a', first_seen: '2026-11-30T10:00:00Z' }, { test: 'b', first_seen: '2026-12-02T10:00:00Z' }, { test: 'c', first_seen: '2026-11-01T10:00:00Z' }] }));
  assert.deepEqual(metrics.escapedFailures(ws, { since: '2026-11-25' }), { '2026-W49': 2 });
  assert.equal(metrics.isoWeek(Date.parse('2026-11-30T10:00:00Z')), '2026-W49');
});
