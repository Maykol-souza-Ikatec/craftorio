// #267: overlayParams (packages/engine/service/seed-runs.js), the `project: true` layer a release start
// (areas/releases.js, its suites read from the project's files passed as `computed`) and scripts/run.js share.
// Seam: the exported overlayParams over a project record and its folder's manifest (.craftorio/project.yaml,
// a temp dir): a computed value is replaced only by this project's or the repository's value, never by a detected
// one or the workflow's default; `notices` gets the one line the app logs and the CLI prints
// ("Project settings: <input>=<value>"), naming only this project's values.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { overlayParams } = require('../../service/seed-runs');

const WF = {
  inputs: {
    task: { type: 'string', default: '' },
    exploratory_suite: { label: 'Exploratory suite', group: 'Tests', type: 'string', enum: ['run', 'skip'], default: 'skip', project: true },
    mode: { label: 'Mode', group: 'How it runs', type: 'string', enum: ['local', 'remote'], default: 'local', project: true },
  },
};

// a project folder; `kindsFeature`: the inputs its manifest gives the feature kind (none: no manifest)
function project(t, { kindsFeature = null, workflowInputs = null } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-267-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  if (kindsFeature) {
    fs.mkdirSync(path.join(folder, '.craftorio'));
    const inputs = Object.entries(kindsFeature).map(([k, v]) => `, ${k}: ${v}`).join('');
    fs.writeFileSync(path.join(folder, '.craftorio', 'project.yaml'), `workflows:\n  - { name: feature, category: solo }\nkinds:\n  feature: { name: feature${inputs} }\n`);
  }
  return { id: 'p1', name: 'P', folder, workflowKinds: { feature: { name: 'feature', inputs: {} } }, ...(workflowInputs ? { workflowInputs } : {}) };
}

const overlay = (p, { inputs, typed = {}, detected = {}, computed = [] }) => {
  const notices = [];
  const out = overlayParams({ project: p, wf: WF }, { file: 'feature.yaml', inputs: { ...inputs }, typed, detected, computed, notices });
  return { out, lines: notices.map((n) => String(n.message)) };
};

test('#267 a computed value gives way to the repository\'s value of the kind', (t) => {
  const { out } = overlay(project(t, { kindsFeature: { exploratory_suite: 'run' } }), { inputs: { exploratory_suite: 'skip' }, computed: ['exploratory_suite'] });
  assert.equal(out.exploratory_suite, 'run');
});

test('#267 a computed value gives way to this project\'s value of the kind, and the line names it', (t) => {
  const p = project(t, { kindsFeature: { exploratory_suite: 'skip' }, workflowInputs: { feature: { exploratory_suite: 'run' } } });
  const { out, lines } = overlay(p, { inputs: { exploratory_suite: 'skip' }, computed: ['exploratory_suite'] });
  assert.deepEqual([out.exploratory_suite, lines], ['run', ['Project settings: exploratory_suite=run']]);
});

test('#267 guard: a computed value stays over a detected value and over the workflow\'s default', (t) => {
  const { out, lines } = overlay(project(t), { inputs: { exploratory_suite: 'run' }, detected: { exploratory_suite: 'skip' }, computed: ['exploratory_suite'] });
  assert.deepEqual([out.exploratory_suite, lines], ['run', []]);
});

test('#267 the line the CLI prints names each of this project\'s values, never a repository value', (t) => {
  const p = project(t, { kindsFeature: { exploratory_suite: 'run' }, workflowInputs: { feature: { mode: 'remote' } } });
  const { out, lines } = overlay(p, { inputs: { task: 'x' } });
  assert.deepEqual([out.mode, out.exploratory_suite, lines], ['remote', 'run', ['Project settings: mode=remote']]);
});

test('#267 guard: a value the command line gave wins over this project\'s and no line names it', (t) => {
  const p = project(t, { workflowInputs: { feature: { mode: 'remote' } } });
  const { out, lines } = overlay(p, { inputs: { task: 'x', mode: 'local' }, typed: { task: 'x', mode: 'local' } });
  assert.deepEqual([out.mode, lines], ['local', []]);
});
