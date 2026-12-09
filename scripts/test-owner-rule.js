// Every engine test file has one owning module (#174, step 2 of #172): a `*.test.js` under
// packages/engine/test/ sits in test/<module>/ (or test/slow/<module>/ for a slow one), never at the
// root of test/ and never in a folder that is no module, so a selection "by module" (#175) finds it.
// The module is the one the test mainly tests: the module of its direct requires; a test that needs
// several modules together (a whole simulated run, the service composition) goes to the highest
// module it requires. Where a new test goes: docs/agents/testing/running-and-placement.md.
// MODULES is the module map of docs/work/modular-monolith (the layers of its spec); the map file
// packages/engine/modules.json (#173) replaces this list when it lands. `fixtures/` and `helpers/`
// hold no test and are not checked; a folder below a module (test/service/contract/) is the module's.
// → [{ file, message }]

const fs = require('fs');
const path = require('path');
const { ownerOf } = require('@craftorio/engine/engine/affected-tests');

const MODULES = [
  'agents',
  'backlog',
  'chat',
  'checks',
  'evidence',
  'front-ai',
  'front-analyser',
  'front-build',
  'front-plan',
  'insights',
  'monitor',
  'night',
  'oracle',
  'platform',
  'po',
  'project',
  'providers',
  'refactor',
  'releases',
  'roadmap',
  'run',
  'run-base',
  'run-git',
  'run-kernel',
  'run-steps',
  'security',
  'service',
  'service-backlog',
  'service-projects',
  'service-runs',
  'service-workspace',
  'shared',
  'supervisor',
  'transport',
  'triggers',
  'workflow',
  'workspace',
  'worktree',
];
const NOT_TESTS = new Set(['fixtures', 'helpers', 'node_modules']);
const TEST_DIR = 'packages/engine/test';

function testFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return NOT_TESTS.has(e.name) ? [] : testFiles(p);
    return e.isFile() && /\.test\.js$/.test(e.name) ? [p] : [];
  });
}


function checkTestOwners(root) {
  const base = path.join(root, TEST_DIR);
  if (!fs.existsSync(base)) return [];
  const out = [];
  for (const abs of testFiles(base).sort()) {
    const parts = path.relative(base, abs).split(path.sep);
    const file = `${TEST_DIR}/${parts.join('/')}`;
    const slow = parts[0] === 'slow';
    const folderParts = parts.length - 1;
    // the folder that must be a module: the rule the module selection (#175) finds a test's module by
    const owner = ownerOf(file);
    if (folderParts === 0 || (slow && folderParts === 1)) {
      const where = slow ? `${TEST_DIR}/slow/<module>/` : `${TEST_DIR}/<module>/`;
      out.push({ file, message: `${file} has no owning module: move it to ${where} (the module it mainly tests, the highest one it requires when it needs several)` });
    } else if (!MODULES.includes(owner)) {
      out.push({ file, message: `${file} sits in "${owner}", which is no module: move it to ${slow ? `${TEST_DIR}/slow/<module>/` : `${TEST_DIR}/<module>/`} (modules: ${MODULES.join(', ')})` });
    }
  }
  return out;
}

module.exports = {
  checkTestOwners,
  MODULES,
};
