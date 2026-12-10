// #184 review follow-ups: GitHub push filters and GitLab rules read for the run's branch (engine/ci-triggers.js),
// the project's CI default (files first, then the Ways of working profile, the real default branch as base), and
// the bundled workflows' routes to pr_open setting the same vars as their route to ci (vars.tested).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ciKindOf, runsOnPullRequests } = require('../../engine/ci-triggers');
const { runDefaultsWith } = require('../../domains/project/project-run-defaults');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');

function repo(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-rv-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
}
const gh = (t, lines) => repo(t, { '.github/workflows/ci.yml': lines.concat(['jobs:', '  t:', '    runs-on: ubuntu-latest', '    steps: [{ run: npm test }]']).join('\n') + '\n' });
const gl = (t, lines) => repo(t, { '.gitlab-ci.yml': lines.join('\n') + '\n' });

// --- GitHub push filters, on the run's branch ---

test('GitHub: a "!" pattern excludes the branch an earlier pattern included', (t) => {
  const dir = gh(t, ['on:', '  push:', "    branches: ['craftorio/**', '!craftorio/skip-*']"]);
  assert.equal(runsOnPullRequests(dir, { branch: 'craftorio/run-1' }), true);
  assert.equal(runsOnPullRequests(dir, { branch: 'craftorio/skip-1' }), false);
});

test('GitHub: branches-ignore excludes the matching branches, runs on the others', (t) => {
  const dir = gh(t, ['on:', '  push:', "    branches-ignore: ['craftorio/**']"]);
  assert.equal(runsOnPullRequests(dir, { branch: 'craftorio/run-1' }), false);
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), true);
});

test('GitHub: a push filtered on tags only runs on no branch', (t) => {
  const dir = gh(t, ['on:', '  push:', "    tags: ['v*']"]);
  assert.equal(runsOnPullRequests(dir, { branch: 'craftorio/run-1' }), false);
  assert.equal(ciKindOf(dir), 'release');
});

test('GitHub: "*" does not cross a "/", "**" does', (t) => {
  const one = gh(t, ['on:', '  push:', "    branches: ['*']"]);
  assert.equal(runsOnPullRequests(one, { branch: 'feat-x' }), true);
  assert.equal(runsOnPullRequests(one, { branch: 'craftorio/run-1' }), false);
  const two = gh(t, ['on:', '  push:', "    branches: ['**']"]);
  assert.equal(runsOnPullRequests(two, { branch: 'craftorio/run-1' }), true);
});

// --- GitLab rules, on the run's branch ---

test('GitLab: a compound if that may hold on a push (|| on the pipeline source) counts as running', (t) => {
  const dir = gl(t, ['test:', '  script: x', '  rules:', '    - if: \'$CI_COMMIT_BRANCH == "main" || $CI_PIPELINE_SOURCE == "push"\'']);
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), true);
});

test('GitLab: only: as a map with no refs (changes) runs on branches', (t) => {
  const dir = gl(t, ['test:', '  script: x', '  only:', '    changes: [src/**/*]']);
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), true);
});

test('GitLab: except: [branches] and except naming the run branch do not run', (t) => {
  assert.equal(runsOnPullRequests(gl(t, ['test:', '  script: x', '  except: [branches]']), { branch: 'feat-x' }), false);
  assert.equal(runsOnPullRequests(gl(t, ['test:', '  script: x', '  except: [feat-x]']), { branch: 'feat-x' }), false);
  assert.equal(runsOnPullRequests(gl(t, ['test:', '  script: x', '  except: [feat-x]']), { branch: 'feat-y' }), true);
});

test('GitLab: a branch regex with the /i flag matches case-insensitively', (t) => {
  const dir = gl(t, ['test:', '  script: x', '  rules:', '    - if: $CI_COMMIT_BRANCH =~ /^FEAT-/i']);
  assert.equal(runsOnPullRequests(dir, { branch: 'feat-x' }), true);
});

// --- the project's CI default (runDefaultsWith) ---

test('ci default: the CI files win over the Ways of working profile', (t) => {
  const dir = gh(t, ['on: workflow_dispatch']);
  assert.equal(runDefaultsWith({ project: { folder: dir }, profile: { ci: 'pr+release' } }).ci, 'release');
});

test('ci default: no CI file takes the profile; no profile either gives null', (t) => {
  const dir = repo(t, { 'README.md': '# x\n' });
  assert.equal(runDefaultsWith({ project: { folder: dir }, profile: { ci: 'release' } }).ci, 'release');
  assert.equal(runDefaultsWith({ project: { folder: dir }, profile: null }).ci, null);
});

test('ci default: the repository default branch is the base a push filter is read against', (t) => {
  const dir = gh(t, ['on:', '  push:', '    branches: [develop]']);
  assert.equal(runDefaultsWith({ project: { folder: dir }, defaultBranch: 'develop' }).ci, 'release');
  assert.equal(runDefaultsWith({ project: { folder: dir }, defaultBranch: null }).ci, 'pr+release');
});

// --- bundled workflows: a route to pr_open sets what its route to ci sets ---

test('bundled workflows: each transition to pr_open sets the same vars as the next transition to ci', () => {
  for (const name of ['feature', 'fix', 'security', 'refactor']) {
    const wf = loadWorkflow(path.join(ROOT, 'workflows', `${name}.yaml`));
    for (const step of wf.steps) {
      const trs = step.transitions || [];
      trs.forEach((tr, i) => {
        if (tr.goto !== 'pr_open') return;
        const ci = trs.slice(i + 1).find((x) => x.goto === 'ci');
        if (!ci) return;
        assert.equal(JSON.stringify(tr.set || null), JSON.stringify(ci.set || null), `${name}.${step.id}: pr_open's set matches ci's`);
      });
    }
  }
});
