// #421 the project option of the PR review: `pr_review: { enabled, threshold, budget_usd }` in the repository's
// .craftorio/project.yaml, or the Project Settings' value (`project.prReview`, the owner's choice), which wins,
// as auto_merge does (#422 projectAutoMerge). Acceptance tests, written before the code: projectPrReview is
// reached through the module object inside each test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const manifest = require('../../domains/project/project-manifest');

function projectDir(t, yamlText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-review-421-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (yamlText != null) {
    fs.mkdirSync(path.join(dir, '.craftorio'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), yamlText);
  }
  return dir;
}

const MANIFEST = 'version: 1\npr_review:\n  enabled: true\n  threshold: 80\n  budget_usd: 2\n';
const fields = (r) => [r?.enabled, r?.threshold, r?.budget_usd];

test('#421 projectPrReview: the manifest\'s pr_review is the project\'s option', (t) => {
  const r = manifest.projectPrReview({ folder: projectDir(t, MANIFEST) });
  assert.deepEqual(fields(r), [true, 80, 2]);
});

test('#421 projectPrReview: a manifest without pr_review → off', (t) => {
  const r = manifest.projectPrReview({ folder: projectDir(t, 'version: 1\n') });
  assert.equal(r.enabled, false);
});

test('#421 projectPrReview: a project without a manifest → off', (t) => {
  const r = manifest.projectPrReview({ folder: projectDir(t, null) });
  assert.equal(r.enabled, false);
});

test('#421 projectPrReview: the Project Settings\' value wins over the manifest', (t) => {
  const r = manifest.projectPrReview({ folder: projectDir(t, MANIFEST), prReview: { enabled: false, threshold: 90, budget_usd: 1 } });
  assert.deepEqual(fields(r), [false, 90, 1]);
});

test('#421 projectPrReview: the Project Settings\' value on, without a manifest', (t) => {
  const r = manifest.projectPrReview({ folder: projectDir(t, null), prReview: { enabled: true, threshold: 70, budget_usd: 3 } });
  assert.deepEqual(fields(r), [true, 70, 3]);
});

test('#421 parseManifest keeps the normalised pr_review', () => {
  const r = manifest.parseManifest(MANIFEST).pr_review;
  assert.deepEqual(fields(r), [true, 80, 2]);
});
