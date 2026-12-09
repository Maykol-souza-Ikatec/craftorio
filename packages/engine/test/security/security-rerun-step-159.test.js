// #159: `type: security_rerun`, the step that runs the finding's tool again, plus the dependency scanners
// (npm-audit, OSV-Scanner), and fails while the finding is still reported. No agent, no model call.
// Acceptance tests written before the code. A tiny workflow of one step, run in a simulation (about a second).
// Contract:
// - The step reads the finding from the run's inputs (tool, kind, package, fixed_version, rule, file, group,
//   findings) and runs `inputs.tool` plus its `scanners` (default npm-audit and osv-scanner).
// - Simulation (the recorded tool output): mockSequences.security_rerun = { <step id>: [recording per visit] }
//   (the last one repeats), each recording in security-demo.js demoOutputs()'s shape
//   ({ npmAudit, npmLock, osv, gitleaks, alerts }), read by the same parsers as the Security tab; a tool the
//   recording lacks reports nothing.
// - Output: { kind: 'security_rerun', status: pass | fail | error | skipped, still: [raw findings still
//   reported], tools: [tool ids run], message }.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun, loadWorkflow } = require('../../engine/workflow');
const { demoOutputs } = require('../../domains/security/security-demo');
process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';

const LIMIT = { timeout: 60000 };
const LODASH = { task: 'Fix lodash', tool: 'npm-audit', kind: 'dependency', package: 'lodash', fixed_version: '4.17.21', rule: '', file: '', group: 'upgrade:lodash@4.17.21', findings: ['0123456789abcdef'] };

function workflowFile(t, step = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rerun-159-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = (type = 'string') => ({ type, default: type === 'array' ? [] : '' });
  const wf = {
    apiVersion: 'craftorio/v1', kind: 'Workflow', metadata: { name: 'rerun-159' },
    inputs: { task: input(), tool: input(), kind: input(), package: input(), fixed_version: input(), rule: input(), file: input(), group: input(), findings: input('array') },
    agents: { a: { provider: 'claude', model: 'm', session: 'ephemeral' } },
    steps: [{
      id: 'final_check', type: 'security_rerun', ...step,
      transitions: [{ when: "output.status == 'fail'", goto: 'end', status: 'failed' }, { when: 'true', goto: 'end' }],
    }],
  };
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, JSON.stringify(wf));
  return { file, dir };
}

async function rerun(t, recordings, inputs = LODASH) {
  const { file, dir } = workflowFile(t);
  const run = new WorkflowRun({ file, inputs, mock: true, runsDir: path.join(dir, 'runs'), mockSequences: { security_rerun: { final_check: recordings } } });
  const events = [];
  run.on('event', (ev) => events.push(ev));
  await run.start();
  return {
    events,
    output: events.find((e) => e.type === 'step.finished' && e.step_id === 'final_check')?.output,
    finished: events.find((e) => e.type === 'workflow.finished'),
  };
}

// the demo's recorded outputs without lodash, in every tool
function withoutLodash() {
  const demo = structuredClone(demoOutputs());
  delete demo.npmAudit.vulnerabilities.lodash;
  demo.osv.results[0].packages = demo.osv.results[0].packages.filter((p) => p.package.name !== 'lodash');
  demo.alerts.dependabot = demo.alerts.dependabot.filter((a) => a.dependency.package.name !== 'lodash');
  return demo;
}

test('#159 a security_rerun step loads without an agent', (t) => {
  assert.equal(loadWorkflow(workflowFile(t).file).steps[0].type, 'security_rerun');
});

test('#159 a security_rerun step refuses an agent', (t) => {
  assert.throws(() => loadWorkflow(workflowFile(t, { agent: 'a' }).file), /security_rerun/);
});

test('#159 security_rerun: the recorded output still has the finding, the step fails with it', LIMIT, async (t) => {
  const { output, finished, events } = await rerun(t, [demoOutputs()]);
  assert.equal(output?.kind, 'security_rerun');
  assert.equal(output.status, 'fail', output.message);
  assert.ok(output.still.some((f) => f.package === 'lodash'), JSON.stringify(output.still));
  assert.equal(finished.status, 'failed');
  assert.equal(events.filter((e) => e.type === 'session.message_sent').length, 0, 'no model call');
});

test('#159 security_rerun: the recorded output no longer has the finding, the step passes', LIMIT, async (t) => {
  const { output, finished } = await rerun(t, [withoutLodash()]);
  assert.equal(output?.status, 'pass', output?.message);
  assert.deepEqual(output.still, []);
  assert.equal(finished.status, 'success');
});

test('#159 security_rerun: the dependency scanners run too, so OSV-Scanner still naming it fails the step', LIMIT, async (t) => {
  const recording = withoutLodash();
  recording.osv = demoOutputs().osv;
  const { output } = await rerun(t, [recording]);
  assert.equal(output?.status, 'fail', output?.message);
  assert.deepEqual(['npm-audit', 'osv-scanner'].filter((id) => !output.tools.includes(id)), []);
});

test('#159 security_rerun: a secret is checked with its own tool, gitleaks', LIMIT, async (t) => {
  const inputs = { ...LODASH, task: 'Remove the secret', tool: 'gitleaks', kind: 'secret', package: '', fixed_version: '', file: 'config/payments.js', group: 'finding:0123456789abcdef' };
  const clean = { ...withoutLodash(), gitleaks: [], alerts: { ...demoOutputs().alerts, secretScanning: [] } };
  const still = await rerun(t, [demoOutputs()], inputs);
  assert.equal(still.output?.status, 'fail', still.output?.message);
  assert.ok(still.output.tools.includes('gitleaks'));
  const gone = await rerun(t, [clean], inputs);
  assert.equal(gone.output?.status, 'pass', gone.output?.message);
});
