// #356 a fresh install runs several workflows at once: the SDLC flow writes the spec (a write-doc run)
// while the person makes the screen's mockup (the designer is a run too). Settings › Execution's
// concurrent runs are on by default in a new workspace, up to the machine profile's limit (2 when the
// machine is unknown); when the limit does refuse a run, the refusal names the run in the way.
// Acceptance tests, written before the code.
//
// Seams (as pr-monitor-service-809.test.js): the runs area on a small ctx (packages/engine/service/areas/runs.js
// gives `active` and slotProblem); the live write-doc run is a fake real (mock: false) entry of ctx.active,
// since automated checks never start real runs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const workspace = require('../../domains/workspace/settings');

const SPEC_RUN = '20261206-171923-c5b0cc1e';

function freshCtx(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'concurrent-356-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ws = setupWorkspace(dir, { persist: false });
  const ctx = { ws, events: new EventEmitter() };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  // the spec of "Resumo do mês" being written: a real write-doc run holding a slot
  ctx.active.set(SPEC_RUN, {
    runId: SPEC_RUN, projectId: 'craftorio-demo', mock: false, status: 'running', approvals: new Map(), prMonitor: null,
    wf: { metadata: { name: 'write-doc' } }, file: path.join(ws.workflows, 'write-doc.yaml'),
    inputs: { kind: 'spec', title: 'Resumo do mês' }, title: 'Resumo do mês',
    pendingGates: () => [], displayNames: () => ({ steps: {} }), stop: () => {},
  });
  return ctx;
}

test('#356 a fresh workspace allows several workflows at once', (t) => {
  const ctx = freshCtx(t);
  assert.equal(workspace.readSettings(ctx.ws).concurrentRuns.enabled, true);
});

test('#356 a workspace saved before keeps its setting: off when it saved none, on when it chose it', (t) => {
  const ctx = freshCtx(t);
  fs.writeFileSync(ctx.ws.settings, JSON.stringify({ language: { interface: 'pt-BR' } }));
  assert.equal(workspace.readSettings(ctx.ws).concurrentRuns.enabled, false);
  assert.match(ctx.slotProblem({ mock: false, projectId: 'craftorio-demo' }), /already running/);
  fs.writeFileSync(ctx.ws.settings, JSON.stringify({ concurrentRuns: { enabled: true, max: 2, perProject: null, countSimulations: false } }));
  assert.equal(workspace.readSettings(ctx.ws).concurrentRuns.enabled, true);
});

test('#356 a fresh workspace starts a mockup designer run while a write-doc run is active', (t) => {
  const ctx = freshCtx(t);
  assert.equal(ctx.slotProblem({ mock: false, projectId: 'craftorio-demo' }), '');
});

test('#356 when the limit refuses a run, the refusal names the run in the way', (t) => {
  const ctx = freshCtx(t);
  workspace.writeSettings(ctx.ws, { concurrentRuns: { enabled: false, max: 2, perProject: null, countSimulations: false } });
  assert.match(ctx.slotProblem({ mock: false, projectId: 'craftorio-demo' }), /write-doc|Resumo do mês/);
});
