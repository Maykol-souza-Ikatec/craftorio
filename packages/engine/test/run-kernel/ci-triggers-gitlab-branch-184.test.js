// #184 review: a GitLab branch pipeline is the MR's head pipeline, so a job the run's branch push runs counts as
// running on merge requests (engine/ci-triggers.js gitlabRunsOnMr); the default branch replaces main / master.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ciKindOf, runsOnPullRequests } = require('../../engine/ci-triggers');

function repo(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-gl-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
}
const gl = (t, lines) => repo(t, { '.gitlab-ci.yml': lines.join('\n') + '\n' });

test('a job with no rules / only runs on every branch: pr+release', (t) => {
  const dir = gl(t, ['stages: [test]', 'test:', '  script: npm test']);
  assert.equal(ciKindOf(dir), 'pr+release');
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), true);
});

test('only: [branches] runs; only: [tags] does not', (t) => {
  assert.equal(runsOnPullRequests(gl(t, ['test:', '  script: x', '  only: [branches]']), { branch: 'feat-x' }), true);
  assert.equal(runsOnPullRequests(gl(t, ['test:', '  script: x', '  only: [tags]']), { branch: 'feat-x' }), false);
});

test('a rule on $CI_COMMIT_BRANCH runs on the named branch only', (t) => {
  const dir = gl(t, ['test:', '  script: x', '  rules:', "    - if: '$CI_COMMIT_BRANCH == \"main\"'"]);
  assert.equal(runsOnPullRequests(dir, { branch: 'main' }), true);
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), false);
  const re = gl(t, ['test:', '  script: x', '  rules:', '    - if: $CI_COMMIT_BRANCH =~ /^feat-/']);
  assert.equal(runsOnPullRequests(re, { branch: 'feat-x' }), true);
});

test('a rule it cannot read, or a bare $CI_COMMIT_BRANCH, counts as running', (t) => {
  assert.equal(runsOnPullRequests(gl(t, ['test:', '  script: x', '  rules:', '    - if: $CI_COMMIT_BRANCH']), { branch: 'feat-x' }), true);
  assert.equal(runsOnPullRequests(gl(t, ['test:', '  script: x', '  rules:', '    - if: $RUN_TESTS == "1"']), { branch: 'feat-x' }), true);
});

test('when: never and default-branch rules do not run on a feature branch', (t) => {
  const dir = gl(t, ['test:', '  script: x', '  rules:', '    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH', '    - when: never']);
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), false);
});

test('workflow rules that allow only tags stop every job', (t) => {
  const dir = gl(t, ['workflow:', '  rules:', '    - if: $CI_COMMIT_TAG', 'test:', '  script: x']);
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), false);
});

test('an include: it cannot read counts as running; hidden jobs and global keys are not jobs', (t) => {
  assert.equal(runsOnPullRequests(gl(t, ['include:', '  - local: ci/test.yml']), { branch: 'feat-x' }), true);
  const hidden = gl(t, ['variables:', '  A: "1"', '.base:', '  script: x', 'release:', '  script: x', '  only: [tags]']);
  assert.equal(runsOnPullRequests(hidden, { branch: 'feat-x' }), false);
});

test('the default branch replaces main / master for a push filter in the profile', (t) => {
  const dir = repo(t, { '.github/workflows/ci.yml': 'on:\n  push:\n    branches: [develop]\njobs: {}\n' });
  assert.equal(ciKindOf(dir), 'pr+release');
  assert.equal(ciKindOf(dir, { base: 'develop' }), 'release');
});
