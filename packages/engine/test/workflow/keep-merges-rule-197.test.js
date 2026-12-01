// #197: `keep_merges` (a suite step's, and a `merge: local` transition's) is a boolean: the loader refuses
// any other value with a clear message and accepts true / false (packages/engine/engine/run/field-rules.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

function withYaml(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-keep-merges-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, text);
  return file;
}

const suiteStep = (value) => `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: wf-keep-merges-suite }
agents: { a: { provider: claude, model: m } }
steps:
  - id: s1
    type: suite
    keep_merges: ${value}
`;

const gateTransition = (value) => `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: wf-keep-merges-gate }
orchestrator:
  worktree: { repo: "C:/repo", base: main, remote: false }
agents: { a: { provider: claude, model: m } }
steps:
  - id: approve
    type: human_approval
    message: "Land it?"
    transitions:
      - when: "approved"
        merge: local
        keep_merges: ${value}
        goto: end
      - when: "rejected"
        goto: end
`;

test('#197 a suite step\'s keep_merges must be true or false', (t) => {
  assert.throws(() => loadWorkflow(withYaml(t, suiteStep('"yes"'))), /keep_merges must be true or false/);
  assert.throws(() => loadWorkflow(withYaml(t, suiteStep('1'))), /keep_merges must be true or false/);
  assert.doesNotThrow(() => loadWorkflow(withYaml(t, suiteStep('true'))));
  assert.doesNotThrow(() => loadWorkflow(withYaml(t, suiteStep('false'))));
});

test('#197 a transition\'s keep_merges must be true or false', (t) => {
  assert.throws(() => loadWorkflow(withYaml(t, gateTransition('"always"'))), /transition keep_merges must be true or false/);
  assert.doesNotThrow(() => loadWorkflow(withYaml(t, gateTransition('true'))));
});
