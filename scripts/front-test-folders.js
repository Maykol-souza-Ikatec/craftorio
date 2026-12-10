// Every front test file belongs to one front module (#241; the ratchet of #506): each module of
// fronts/modules.json (#239) names its test folder in `tests` (fronts/<front>/test/<suite> for a
// screen, packages/ui-kit/test/<module> for a kit module, packages/shared/test for the base models
// and catalogs). A `*.test.js` under a test root (the `<package>/test` of a module's folder, and every
// fronts/<front>/test) sits in a module's folder or below it, or in <package>/test/slow/<folder>/ for
// a slow one. A front test outside every module's folder is a finding of `npm run check` (rule
// `front-test-folders`) naming it and the folder it belongs in: the module of the same test root its
// direct requires or the module names it quotes (`loadApp({ modules: ['build/backlog'] })`) point to
// most, else `<package>/test/<suite>/` with that root's module folders. The front tests outside a
// module's folder on 2026-12-09 are frozen in FROZEN_FILE: the list may only shrink (a listed file
// that is gone, or now sits in its module's folder, is a finding too). `fixtures/` and `helpers/`
// hold no test. No module map: nothing to check.
// Where a new test goes: docs/agents/testing/running-and-placement.md.
//
//   checkFrontTestFolders(root)   [{ file, message }]
//   node scripts/front-test-folders.js --write   drops from FROZEN_FILE the tests moved or gone
//                                                (never adds one; creates the list when missing)

'use strict';

const fs = require('fs');
const path = require('path');
const { requireEdges } = require('./source-scan');
const {
  frontModules,
  frontModulesOf,
  posix,
  workspaces,
} = require('./source-tree');

const ROOT = path.join(__dirname, '..');
const FROZEN_FILE = 'scripts/front-test-roots.json';
const NOT_TESTS = new Set(['fixtures', 'helpers', 'node_modules']);

function walk(root, dir) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return NOT_TESTS.has(e.name) ? [] : walk(root, rel);
    return e.isFile() && e.name.endsWith('.test.js') ? [rel] : [];
  });
}

// { testRoot: { module: folder } }: each module's test folder (its `tests`, relative to its test root,
// '' for the whole root), by test root; every fronts/<front> workspace's test root is one, even with
// no module
function testRoots(root, map) {
  const out = {};
  for (const w of workspaces(root).filter((x) => x.dir.startsWith('fronts/'))) out[`${w.dir}/test`] = {};
  for (const [name, m] of Object.entries(map.modules)) {
    const at = typeof m.tests === 'string' ? posix(m.tests).replace(/\/+$/, '').match(/^(.*?\/test)(?:\/(.+))?$/) : null;
    if (!at) continue;
    (out[at[1]] = out[at[1]] || {})[name] = at[2] || '';
  }
  return out;
}

// the front tests outside every module's folder: [{ file, base, slow }], sorted
function outsideTests(root, map) {
  const out = [];
  for (const [base, folders] of Object.entries(testRoots(root, map))) {
    const owned = Object.values(folders);
    for (const file of walk(root, base)) {
      const parts = file.slice(base.length + 1).split('/');
      const slow = parts[0] === 'slow';
      const folder = (slow ? parts.slice(1, -1) : parts.slice(0, -1)).join('/');
      if (!owned.some((f) => f === '' || folder === f || folder.startsWith(`${f}/`))) out.push({ file, base, slow });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

// the module of the test root `base` a test mainly tests: the most named one among the modules of the
// files it requires and the module names it quotes; null when none
function moduleOf(root, map, file, folders) {
  const count = new Map();
  const add = (m) => { if (m && folders[m]) count.set(m, (count.get(m) || 0) + 1); };
  for (const [, to] of requireEdges(root, [path.join(root, file)])) {
    for (const m of frontModulesOf(map, posix(path.relative(root, to)))) add(m);
  }
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  for (const m of text.matchAll(/['"`]([a-z0-9-]+\/[a-z0-9-]+)['"`]/g)) if (map.modules[m[1]]) add(m[1]);
  const best = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? best[0] : null;
}

function readFrozen(root) {
  const file = path.join(root, FROZEN_FILE);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).files || [] : [];
}

function checkFrontTestFolders(root = ROOT) {
  const map = frontModules(root);
  if (!map) return [];
  const roots = testRoots(root, map);
  const frozen = new Set(readFrozen(root));
  const outside = outsideTests(root, map);
  const out = [];
  for (const { file, base, slow } of outside) {
    if (frozen.has(file)) continue;
    const folders = roots[base];
    const name = moduleOf(root, map, file, folders);
    const where = `${base}/${slow ? 'slow/' : ''}${name ? folders[name] : base.startsWith('fronts/') ? '<suite>' : '<module>'}/`.replace(/\/\/$/, '/');
    const which = name ? `the module ${name} it mainly tests` : `the module of ${base} it mainly tests; folders: ${Object.values(folders).filter(Boolean).sort().join(', ')}`;
    out.push({ file, message: `${file} is a new front test outside its module's test folder: move it to ${where} (${which}, fronts/modules.json)` });
  }
  const now = new Set(outside.map((o) => o.file));
  for (const file of [...frozen].sort()) {
    if (!now.has(file)) out.push({ file: FROZEN_FILE, message: `${FROZEN_FILE} lists ${file}, which is gone or now in its module's folder: remove it from the list (it may only shrink)` });
  }
  return out;
}

function writeFrozen(root = ROOT) {
  const map = frontModules(root);
  // an existing list only shrinks: a test that is not listed yet stays a finding
  const listed = fs.existsSync(path.join(root, FROZEN_FILE)) ? new Set(readFrozen(root)) : null;
  const files = (map ? outsideTests(root, map).map((o) => o.file) : []).filter((f) => !listed || listed.has(f));
  const about = 'Front tests outside every module test folder (#506, #241: the `tests` of fronts/modules.json), frozen until they move into their module: the list may only shrink (scripts/front-test-folders.js)';
  const body = files.map((f) => `    ${JSON.stringify(f)}`).join(',\n');
  fs.writeFileSync(path.join(root, FROZEN_FILE), `{\n  "about": ${JSON.stringify(about)},\n  "files": [\n${body}\n  ]\n}\n`);
  return files.length;
}

if (require.main === module) {
  if (process.argv.includes('--write')) console.log(`${FROZEN_FILE}: ${writeFrozen(ROOT)} file(s)`);
  else {
    const problems = checkFrontTestFolders(ROOT);
    for (const p of problems) console.log(p.message);
    console.log(problems.length ? `front-test-folders: ${problems.length} finding(s)` : 'front-test-folders: ok');
    process.exitCode = problems.length ? 1 : 0;
  }
}

module.exports = {
  checkFrontTestFolders,
  FROZEN_FILE,
  writeFrozen,
};
