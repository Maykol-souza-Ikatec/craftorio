// #279: the developer's prompt names the run's commit prefix, `{{ commit_prefix('<workflow>') }}` rendered with the
// run's own ctx (packages/engine/engine/workflow.js ctx.commit_prefix): the first issue's `type:*` label and its
// `area:*` label (type:bug + area:releases -> fix(releases)), else the workflow's type. Seam: a WorkflowRun built
// on a bundled workflow (mock, not started) and the template renderer the sessions use.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../engine/workflow');
const { render } = require('../../engine/run/templates');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const ISSUE = { number: 274, url: 'https://github.com/o/r/issues/274', title: 'Release history', labels: ['type:bug', 'area:releases'] };

// the required inputs of the bundled workflows (the run is built, never started)
const inputsFor = (dir) => ({ task: 'Fix the release history', repo_path: dir, project_path: dir });

function promptOf(t, file, agent, issues) {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-prefix-279-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const run = new WorkflowRun({ file: path.join(ROOT, 'workflows', file), inputs: inputsFor(runsDir), mock: true, runsDir, skillsDirs: [], issues });
  const text = run.wf.agents?.[agent]?.system_prompt;
  assert.equal(typeof text, 'string', `${file} ${agent} has a system_prompt`);
  return render(text, run.ctx);
}

for (const [file, agent] of [['feature.yaml', 'developer'], ['fix.yaml', 'developer'], ['test-backfill.yaml', 'developer']]) {
  test(`#279 ${file} ${agent}: a type:bug + area:releases issue gives fix(releases) in the prompt`, (t) => {
    const text = promptOf(t, file, agent, [ISSUE]);
    assert.match(text, /`fix\(releases\): <imperative subject> \(#<n>\)`/);
    assert.doesNotMatch(text, /commit_prefix/);
  });
}

for (const [file, agent, type] of [['feature.yaml', 'developer', 'feat'], ['refactor.yaml', 'developer', 'refactor'], ['fix.yaml', 'developer', 'fix'], ['test-backfill.yaml', 'developer', 'test']]) {
  test(`#279 ${file} ${agent}: an issue without labels gets the workflow's type (${type})`, (t) => {
    const text = promptOf(t, file, agent, [{ number: 9, url: 'https://github.com/o/r/issues/9', title: 'x', labels: [] }]);
    assert.match(text, new RegExp(`\`${type}: <imperative subject> \\(#<n>\\)\``));
  });
}

test('#279 security.yaml: both fixers get the prefix, fix for the security workflow', (t) => {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-prefix-279-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const run = new WorkflowRun({ file: path.join(ROOT, 'workflows', 'security.yaml'), inputs: inputsFor(runsDir), mock: true, runsDir, skillsDirs: [] });
  const prompts = Object.values(run.wf.agents || {}).map((a) => String(a.system_prompt || '')).filter((p) => p.includes('commit_prefix'));
  assert.equal(prompts.length, 2, 'two agents name the prefix');
  for (const p of prompts) assert.match(render(p, run.ctx), /`fix: <imperative subject> \(#<n>\)`/);
});

test('#279 the prompt tells a project keeping its own convention to keep it', (t) => {
  const text = promptOf(t, 'feature.yaml', 'developer', [ISSUE]);
  assert.match(text, /unless the project keeps its own convention|own convention/);
});
