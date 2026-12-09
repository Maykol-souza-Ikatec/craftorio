// v1.5.0's Mac build: missingBaselines walks the whole repository, and read a .feature file of a repository copy
// another test was writing under .test-output/ (gone a moment later: ENOENT). The tests' scratch folder is never
// the project's sources: test-ids.js listFiles skips it, as .git and node_modules.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { missingBaselines } = require('../../engine/visual-baselines');
const { listFiles } = require('../../engine/test-ids');

test('a .feature file under .test-output/ is not a scenario of the project', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-test-output-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const feature = '@issue-1 @visual\nFeature: x\n  Scenario: y\n    Then it looks like the baseline "zz-shot.png"\n';
  for (const dir of ['features', '.test-output/copy/features']) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'a.feature'), feature);
  }
  assert.deepEqual(listFiles(root, '', ['.feature']), ['features/a.feature']);
  assert.deepEqual(missingBaselines(root, { issues: ['1'], platform: 'linux' }).map((m) => m.feature), ['features/a.feature']);
});
