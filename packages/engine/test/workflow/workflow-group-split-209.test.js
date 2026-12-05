// #209: a step the run passes through between two steps of a group, but in no group itself, made the
// Roadmap count a new round of that group ("Round 3" in the 2nd round). Acceptance tests written
// before the change:
// - workflows/feature.yaml puts rule_check and docs_check, which run between develop and secret_scan, in
//   develop's group (#306: it replaced this repository's own hero copies, .craftorio/workflows/*-hero.yaml,
//   where these checks were first written);
// - loading a workflow reports, in its `warnings` (loadWorkflow, #286: problems that do not stop a
//   run), a step in no group that sits between two steps of the same group. A warning, not an error:
//   a user's workflow laid out so still runs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const WORKFLOWS = ['feature.yaml'];
const groupOf = (wf, id) => (wf.groups || []).find((g) => (g.steps || []).includes(id))?.name ?? null;

for (const name of WORKFLOWS) {
  test(`#209 ${name}: rule_check and docs_check are in develop's group`, () => {
    const wf = loadWorkflow(path.join(ROOT, 'workflows', name));
    const ids = wf.steps.map((s) => s.id);
    const develop = groupOf(wf, 'develop');
    assert.ok(develop, 'develop is in a group');
    for (const id of ['rule_check', 'docs_check']) {
      assert.ok(ids.includes(id), `${id} is a step of ${name}`);
      assert.equal(groupOf(wf, id), develop, `${id} in the group of develop (${develop})`);
    }
  });

  // #209 (review): check_failed and check_environment run between rule_check visits, so neither may be in
  // no group. #306: the hero copies kept them in rule_check's group; feature.yaml keeps them in Validate,
  // beside the test failures they also answer, which splits no group (the warning test below).
  test(`#209 ${name}: check_failed and check_environment are each in a group`, () => {
    const wf = loadWorkflow(path.join(ROOT, 'workflows', name));
    assert.ok(groupOf(wf, 'rule_check'), 'rule_check is in a group');
    for (const id of ['check_failed', 'check_environment']) {
      assert.ok(wf.steps.some((s) => s.id === id), `${id} is a step of ${name}`);
      assert.ok(groupOf(wf, id), `${id} is in a group`);
    }
  });

  test(`#209 ${name}: loads with no warning about a step splitting a group`, () => {
    const wf = loadWorkflow(path.join(ROOT, 'workflows', name));
    assert.deepEqual(warningsOf(wf).filter((w) => /group/i.test(w)), []);
  });
}

// build → check → ship, check in group "Develop" only when `checkGrouped`
function fixture(t, checkGrouped) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-split-209-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  const step = (id, next) => ({ id, agent: 'dev', prompt: `Do ${id}.`, transitions: [{ goto: next }] });
  fs.writeFileSync(file, yaml.dump({
    apiVersion: 'craftorio/v1',
    kind: 'Workflow',
    metadata: { name: 'group-split' },
    providers: { p: { type: 'claude-code', command: 'claude', args: ['-p'] } },
    agents: { dev: { provider: 'p', model: 'm' } },
    steps: [step('build', 'check'), step('check', 'ship'), step('ship', 'end')],
    groups: [{ name: 'Develop', steps: checkGrouped ? ['build', 'check', 'ship'] : ['build', 'ship'] }],
  }));
  return file;
}
const warningsOf = (wf) => (Array.isArray(wf.warnings) ? wf.warnings : []).map(String);

test('#209 a step in no group between two steps of a group is reported in the workflow\'s warnings, the workflow still loads', (t) => {
  const wf = loadWorkflow(fixture(t, false));
  const hits = warningsOf(wf).filter((w) => /\bcheck\b/.test(w) && /Develop/.test(w));
  assert.equal(hits.length, 1, `warnings: ${JSON.stringify(warningsOf(wf))}`);
});

test('#209 the same workflow with the step in the group reports nothing about groups', (t) => {
  const wf = loadWorkflow(fixture(t, true));
  assert.deepEqual(warningsOf(wf).filter((w) => /\bcheck\b|Develop|group/i.test(w)), []);
});
