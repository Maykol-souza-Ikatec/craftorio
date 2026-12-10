// New front tests go in their module's test folder (#506, a ratchet before step 3 of the frontend
// plan, #241, moves every front test into its module): a `*.test.js` under fronts/<front>/test/ sits
// in fronts/<front>/test/<suite>/ (or test/slow/<suite>/ for a slow one), <suite> the part after the
// slash of a module `<front>/<suite>` of fronts/modules.json (#239). A front test outside a module's
// folder is a finding of `npm run check` (rule `front-test-folders`) naming the folder it belongs in:
// the module of the same front its direct requires or the module names it quotes (`loadApp({ modules:
// ['build/backlog'] })`) point to most, else `fronts/<front>/test/<suite>/` with the front's suites.
// The front tests outside a module's folder on 2026-12-09 are frozen in FROZEN_FILE: the list may
// only shrink (a listed file that is gone, or now sits in its module's folder, is a finding too).
// `fixtures/` and `helpers/` hold no test. No module map: nothing to check.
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

// { front: [suite] } for each front workspace (fronts/<front>) the map has modules of
function frontSuites(root, map) {
  const out = {};
  for (const w of workspaces(root).filter((x) => x.dir.startsWith('fronts/'))) {
    const front = w.dir.slice('fronts/'.length);
    out[front] = Object.keys(map.modules).filter((m) => m.startsWith(`${front}/`)).map((m) => m.slice(front.length + 1)).sort();
  }
  return out;
}

// the front tests outside their module's folder: [{ file, front }], sorted
function outsideTests(root, map) {
  const out = [];
  for (const [front, suites] of Object.entries(frontSuites(root, map))) {
    const base = `fronts/${front}/test`;
    for (const file of walk(root, base)) {
      const parts = file.slice(base.length + 1).split('/');
      const folder = parts[0] === 'slow' ? parts.slice(1, -1) : parts.slice(0, -1);
      if (!folder.length || !suites.includes(folder[0])) out.push({ file, front, slow: parts[0] === 'slow' });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

// the suite of `front` a test mainly tests: the most named module of that front among the files it
// requires and the module names it quotes; null when none
function suiteOf(root, map, file, front) {
  const count = new Map();
  const add = (m) => { if (m && m.startsWith(`${front}/`)) count.set(m, (count.get(m) || 0) + 1); };
  for (const [, to] of requireEdges(root, [path.join(root, file)])) {
    for (const m of frontModulesOf(map, posix(path.relative(root, to)))) add(m);
  }
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  for (const m of text.matchAll(/['"`]([a-z0-9-]+\/[a-z0-9-]+)['"`]/g)) if (map.modules[m[1]]) add(m[1]);
  const best = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? best[0].slice(front.length + 1) : null;
}

function readFrozen(root) {
  const file = path.join(root, FROZEN_FILE);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).files || [] : [];
}

function checkFrontTestFolders(root = ROOT) {
  const map = frontModules(root);
  if (!map) return [];
  const suites = frontSuites(root, map);
  const frozen = new Set(readFrozen(root));
  const outside = outsideTests(root, map);
  const out = [];
  for (const { file, front, slow } of outside) {
    if (frozen.has(file)) continue;
    const suite = suiteOf(root, map, file, front);
    const where = `fronts/${front}/test/${slow ? 'slow/' : ''}${suite || '<suite>'}/`;
    const which = suite ? `the module ${front}/${suite} it mainly tests` : `the module of ${front} it mainly tests; suites: ${suites[front].join(', ')}`;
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
  const about = 'Front tests outside their module test folder (#506), frozen until step 3 of #241 moves them: the list may only shrink (scripts/front-test-folders.js)';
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
