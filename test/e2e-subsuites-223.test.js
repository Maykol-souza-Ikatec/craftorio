// #223: the three suites over 25 scenarios after the merges (ai/agents-and-oracle, build/backlog,
// build/workflows) are split into sub-suites like #221's (test/e2e-subsuites-221.test.js): each
// sub-suite is named <suite>-<sub>, lives in <suite folder>/<sub>, and has a source file that selects
// it without its siblings, so a run executes only the sub-suite its change touches.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const readSuites = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'e2e-suites.json'), 'utf8')).suites;
const SPLIT = {
  'ai/agents-and-oracle': 'fronts/ai/features/agents-and-oracle',
  'build/backlog': 'fronts/build/features/backlog',
  'build/workflows': 'fronts/build/features/workflows',
};
const idOf = (s) => `${s.front}/${s.suite}`;
const subsOf = (id) => readSuites().filter((s) => s.parent && `${s.front}/${s.parent}` === id);

test('#223 the three suites are split: no flat entry left, sub-suites named and placed like #221\'s', () => {
  const suites = readSuites();
  assert.deepEqual(suites.filter((s) => SPLIT[idOf(s)]).map(idOf), []);
  for (const [id, folder] of Object.entries(SPLIT)) {
    const parent = id.split('/')[1];
    const subs = subsOf(id);
    assert.equal(subs.length >= 2, true, `${id}: split into sub-suites`);
    for (const s of subs) {
      assert.equal(s.suite.startsWith(`${parent}-`), true, `${idOf(s)}: named <suite>-<sub>`);
      assert.equal(s.folder, `${folder}/${s.suite.slice(parent.length + 1)}`, `${idOf(s)}: folder`);
    }
  }
  // no feature file is left at the top of a split suite's folder
  const { featureFiles } = require('../scripts/e2e-inventory');
  const loose = featureFiles(ROOT).filter((f) => Object.values(SPLIT).some((d) => path.posix.dirname(f) === d));
  assert.deepEqual(loose, []);
});

test('#223 each new sub-suite has a source file that selects it without its siblings', () => {
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').filter((f) => f && !f.endsWith('.feature') && !/(^|\/)(features|test)\//.test(f));
  const { globToRegExp } = require('@craftorio/shared/globs');
  const { selectE2e } = require('../scripts/e2e-screens');
  for (const id of Object.keys(SPLIT)) {
    const subs = subsOf(id);
    const names = subs.map((s) => s.suite);
    for (const s of subs) {
      const res = s.sources.map((g) => globToRegExp(g));
      const own = files.filter((f) => res.some((re) => re.test(f)));
      const alone = own.find((f) => {
        const picked = selectE2e({ root: ROOT, files: [f] }).suites.map((x) => x.suite).filter((n) => names.includes(n));
        return picked.length === 1 && picked[0] === s.suite;
      });
      assert.equal(Boolean(alone), true, `${idOf(s)}: every one of its source files also selects a sibling`);
    }
  }
});
