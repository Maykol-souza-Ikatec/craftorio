// #267: a workflow input marked `project: true` is a parameter the project's Settings › "Parâmetros do workflow"
// edits per kind of work. Acceptance tests written before the code.
//
// Contract assumed here (the developer implements exactly this):
// - packages/engine/engine/run/field-rules.js FIELD_RULES has an entry { field: 'inputs.*.project', type: 'boolean' }
//   (the field reference lists it like the other checked fields), and packages/engine/engine/run/load.js applies it:
//   loadWorkflow keeps `project: true` on the loaded input (wf.inputs.<name>.project === true) and refuses a
//   non-boolean `project` (e.g. "yes") with an Error whose message names the input and the field `project`.
//   Assumption: input fields are not type-checked by the loader today (only `starts`); the issue says field-rules.js
//   and load.js "accept the `project` field", read here as "a typed, checked field" like the table's other booleans.
// - workflows/feature.yaml, fix.yaml and release.yaml mark their configurable inputs `project: true`; every
//   `project: true` input of the three has a `group` (strict reading: the settings group the parameters by it);
//   feature's push_after_merge is `project: true` and keeps `show_if: "mode == 'local'"`; fix's `mode` is one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const bundled = (name) => loadWorkflow(path.join(root, 'workflows', name));
const loadRules = () => require('../../engine/run/field-rules');

const fixture = (projectValue) => `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: fixture-267
inputs:
  review_depth:
    label: "Review depth"
    group: Review
    type: string
    enum: [quick, deep]
    default: quick
    project: ${projectValue}
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "do the work"
`;

function writeFixture(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-267-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'fixture-267.yaml');
  fs.writeFileSync(file, text);
  return file;
}

const errorOf = (file) => { try { loadWorkflow(file); return null; } catch (e) { return e.message; } };
const projectInputs = (wf) => Object.entries(wf.inputs || {}).filter(([, d]) => d && d.project === true).map(([k]) => k);

// ---- the field rule ---------------------------------------------------------------------------------

test('#267 loadWorkflow accepts `project: true` on an input and keeps it on the loaded input', (t) => {
  const wf = loadWorkflow(writeFixture(t, fixture('true')));
  assert.equal(wf.inputs.review_depth.project, true);
});

test('#267 loadWorkflow refuses a non-boolean `project` on an input, naming the field', (t) => {
  const message = errorOf(writeFixture(t, fixture('"yes"')));
  assert.equal(typeof message, 'string', 'the loader refuses project: "yes"');
  assert.match(message, /project/);
  assert.match(message, /review_depth/);
});

test('#267 the field rule table has the input field `project`, a boolean', () => {
  const rule = (loadRules().FIELD_RULES || []).find((r) => r.field === 'inputs.*.project');
  assert.equal(rule?.type ?? null, 'boolean');
});

// ---- the bundled workflows ----------------------------------------------------------------------------

for (const name of ['feature.yaml', 'fix.yaml', 'release.yaml']) {
  test(`#267 ${name} has at least one input with project: true`, () => {
    assert.ok(projectInputs(bundled(name)).length > 0, `${name}: no project: true input`);
  });

  test(`#267 every project: true input of ${name} has a group`, () => {
    const wf = bundled(name);
    const names = projectInputs(wf);
    const ungrouped = names.filter((k) => !String(wf.inputs[k].group || '').trim());
    assert.deepEqual([names.length > 0, ungrouped], [true, []]);
  });
}

test('#267 feature.yaml: push_after_merge is a project parameter shown only in Local mode', () => {
  const def = bundled('feature.yaml').inputs.push_after_merge;
  assert.deepEqual([def.project, String(def.show_if).replace(/\s+/g, ' ').trim()], [true, "mode == 'local'"]);
});

test('#267 feature.yaml and fix.yaml: mode is a project parameter with a group', () => {
  for (const name of ['feature.yaml', 'fix.yaml']) {
    const def = bundled(name).inputs.mode;
    assert.deepEqual([name, def.project, Boolean(String(def.group || '').trim())], [name, true, true]);
  }
});

test('#267 feature.yaml: the task, the issue and the repository are never project parameters (they are per run)', () => {
  const inputs = bundled('feature.yaml').inputs;
  assert.deepEqual(['task', 'issue', 'issues', 'repo_path'].filter((k) => inputs[k]?.project === true), []);
});
