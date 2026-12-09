// #148 a chained resume keeps the full path: restoreLightPath (run/setup.js) puts `vars.light_path: full`
// on the start notice, so the resumed run's own log carries it for the next resume (supervisor.js lightPathOf).
'use strict';
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { methods } = require('../../engine/run/setup');
const { WorkflowRun } = require('../../engine/workflow');
const { Recorder } = require('../../engine/recorder');
const supervisor = require('../../domains/supervisor/supervisor');
const { tempWorkflow } = require('../engine-helpers');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.05';

test('#148 restoreLightPath records light_path full on the start notice of a resumed run', () => {
  const notice = { level: 'info', message: 'light path: complexity 1' };
  const run = { lightStart: true, lightNotice: notice, inputs: { route: 'auto', complexity: 1 }, ctx: { vars: { light_path: 'full' } } };
  methods.restoreLightPath.call(run);
  assert.deepEqual(notice.vars, { light_path: 'full' });
  assert.match(notice.message, /full path/);
});

test('#148 restoreLightPath leaves the notice alone when the run never gave the light path up', () => {
  const notice = { level: 'info', message: 'light path: complexity 1' };
  const run = { lightStart: true, lightNotice: notice, inputs: { route: 'auto', complexity: 1 }, ctx: { vars: {} } };
  methods.restoreLightPath.call(run);
  assert.equal(notice.vars, undefined);
});

// A small workflow with the light path's inputs: one agent step, no transitions.
const LIGHT_YAML = `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: light-resume }
inputs:
  task: { type: string, default: "Fix a typo" }
  route: { type: string, enum: [full, light, auto], default: auto }
  complexity: { type: number, default: 0 }
  ui_folders: { type: array, default: [] }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "do it"
`;

async function resumed(t, lightPath) {
  const { file } = tempWorkflow(t, LIGHT_YAML);
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'light-resume-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const run = new WorkflowRun({
    file, inputs: { complexity: 1, ui_folders: ['apps/desktop/renderer'] }, mock: true, runsDir,
    resume: { runId: 'prev', fromStep: 'work', steps: {}, sessions: {}, handoffs: {}, lightPath },
  });
  const rec = new Recorder(run.runDir);
  const events = [];
  run.on('event', (ev) => { rec.write(ev); events.push(ev); });
  await run.start();
  const finished = events.find((e) => e.type === 'workflow.finished');
  assert.equal(finished && finished.status, 'success', finished && finished.error);
  return { run, events };
}

test('#148 a resumed run that had given the light path up says full path at its start, with vars.light_path full on that log event, and its own resume reads it back', async (t) => {
  const { run, events } = await resumed(t, 'full');
  const firstStep = events.findIndex((e) => e.type === 'step.started');
  const startLogs = events.slice(0, firstStep).filter((e) => e.type === 'log');
  const notice = startLogs.find((e) => /full path/i.test(String(e.message)));
  assert.ok(notice, `no full path notice before the first step: ${startLogs.map((e) => e.message).join(' | ')}`);
  assert.equal(notice.vars && notice.vars.light_path, 'full');
  assert.equal(startLogs.some((e) => /^light path/i.test(String(e.message))), false);
  // the next resume (A -> B -> C) keeps the full path: resumeSpec reads it from B's own log
  assert.equal(supervisor.resumeSpec(run.runDir, 'work').lightPath, 'full');
});

test('#148 a resumed run that never gave the light path up keeps the light path notice, with no vars', async (t) => {
  const { run, events } = await resumed(t, null);
  const notice = events.find((e) => e.type === 'log' && /light path/i.test(String(e.message)));
  assert.ok(notice, 'no light path notice');
  assert.match(String(notice.message), /^light path/i);
  assert.equal(notice.vars, undefined);
  assert.equal(supervisor.resumeSpec(run.runDir, 'work').lightPath, null);
});
