// @ts-check
// Semgrep and zizmor temporarily disabled (the owner, 2026-12-06, security-tools.js PAUSED):
// - their rows say `paused: true` and their state is `paused`, whatever the store knows of their last run;
// - the other tools that apply keep their state (npm audit stays runnable);
// - the tab leaves out a finding only paused tools report, keeps one another tool also reports, and keeps a review
//   note (no tool); the counts follow what is shown;
// - the paused findings stay in the store (view reads, never writes);
// - a simulation (CRAFTORIO_SIMULATION_ONLY, every test and screenshot) keeps every tool, so the recorded outputs read
//   as before.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tools = require('../../domains/security/security-tools');
const findings = require('../../domains/security/security-findings');

const PAUSED = ['semgrep', 'zizmor'];
const ENV = 'CRAFTORIO_SIMULATION_ONLY';

// runs `fn` as the app outside a simulation (the tests run inside one), then puts the environment back
function outsideSimulation(fn) {
  const before = process.env[ENV];
  delete process.env[ENV];
  try { return fn(); } finally { if (before === undefined) delete process.env[ENV]; else process.env[ENV] = before; }
}

// the detected facts of a temporary JavaScript project with a lock file, code and a GitHub workflow (npm audit,
// OSV-Scanner, Semgrep, zizmor and actionlint apply)
function detected() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-paused-'));
  const files = { 'package.json': '{"name":"x"}', 'package-lock.json': '{"lockfileVersion":3,"packages":{}}', 'src/a.js': 'module.exports = 1;\n', '.github/workflows/ci.yml': 'on: push\n' };
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true });
    fs.writeFileSync(path.join(folder, rel), content);
  }
  try { return tools.detect({ folder }); } finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

test('Semgrep and zizmor are temporarily disabled; the other tools are not', () => outsideSimulation(() => {
  for (const id of PAUSED) assert.equal(tools.isPaused(id), true, id);
  for (const id of ['npm-audit', 'osv-scanner', 'gitleaks', 'platform-alerts', 'actionlint', 'trivy']) assert.equal(tools.isPaused(id), false, id);
}));

test('a simulation keeps every tool: nothing is paused', () => {
  for (const id of PAUSED) assert.equal(tools.isPaused(id, { [ENV]: '1' }), false, id);
});

test('a paused tool\'s row is paused, even after a run; npm audit keeps its state', () => outsideSimulation(() => {
  const rows = tools.toolsFor(detected());
  for (const id of PAUSED) {
    const tool = rows.find((t) => t.id === id);
    assert.equal(tool.paused, true, id);
    const row = tools.rowOf(tool, { saved: { lastRun: '2026-12-06T15:22:31.593Z', status: 'ok', count: 10 } });
    assert.equal(row.state, 'paused', id);
  }
  const npm = rows.find((t) => t.id === 'npm-audit');
  assert.equal(npm.paused, false);
  assert.equal(tools.rowOf(npm, { saved: { lastRun: '2026-12-06T15:22:31.593Z', status: 'ok', count: 0 } }).state, 'ok');
}));

test('the tab leaves out the findings only paused tools report, and keeps them in the store', () => outsideSimulation(() => {
  const state = {
    version: 1,
    lastRun: '2026-12-06T15:22:31.593Z',
    tools: {},
    findings: {
      dep: { id: 'dep', kind: 'dependency', package: 'tinypool', severity: 'critical', tools: ['npm-audit', 'osv-scanner'], firstRun: 'x', lastSeen: '2026-12-06T15:22:31.593Z' },
      sem: { id: 'sem', kind: 'code', rule: 'path-join-resolve-traversal', severity: 'medium', tools: ['semgrep'], firstRun: 'x', lastSeen: '2026-12-06T15:22:31.593Z' },
      ziz: { id: 'ziz', kind: 'code', rule: 'unpinned-uses', severity: 'high', tools: ['zizmor'], firstRun: 'x', lastSeen: '2026-12-06T15:22:31.593Z' },
      both: { id: 'both', kind: 'code', rule: 'mutable-action-tag', severity: 'high', tools: ['zizmor', 'actionlint'], firstRun: 'x', lastSeen: '2026-12-06T15:22:31.593Z' },
      note: { id: 'note', kind: 'code', rule: 'review', severity: 'low', tools: [], firstRun: 'x', lastSeen: '2026-12-06T15:22:31.593Z' },
    },
  };
  const { findings: shown, counts } = findings.view(state);
  assert.deepEqual(shown.map((f) => f.id).sort(), ['both', 'dep', 'note']);
  assert.equal(counts.open, 3);
  assert.equal(counts.severity.medium || 0, 0);
  assert.deepEqual(Object.keys(state.findings).sort(), ['both', 'dep', 'note', 'sem', 'ziz']);
}));
