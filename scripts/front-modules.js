// The front module map (#239, phase 2 of #172): fronts/modules.json puts every front source file
// (scripts/source-tree.js frontSourceFiles) in exactly one of the front's modules, each with a layer
// (0 the models and the catalogs … 5 the apps' pages), the E2E suites a screen module matches
// (e2e-suites.json), the page globals its files define and the window.api methods
// (packages/contract/contract.json) its files call. The globals and the channels are read from the
// code (scripts/source-scan.js, the scanners scripts/dep-map.js uses), never kept by hand.
//
//   checkFrontModules(root)  [{ file, message }]: a front file in no module or in two, a layer out of
//                            0..5, a suite e2e-suites.json lacks, globals or channels the code no
//                            longer matches (npm run check, rule `front-modules`); [] without a map
//   writeFrontModules(root)  rewrites each module's globals and channels from the code
//   modulesReport(root)      the report of `node scripts/dep-map.js --modules`: the modules (files,
//                            the unit tests requiring them, the suites), the uses per pair of modules
//                            (requires + globals, one per pair of files), the uses against the layers
//                            (a module using a module of a higher layer) and the cycles between modules
//   analyse(root)            the facts the three above share
//   pageDefiners(root, map)  the files' modules, the page scripts and the definer of each page global
//                            (shared with scripts/dep-map.js globalUseEdges, the layers rule's edges)
//
//   node scripts/front-modules.js            the check's findings
//   node scripts/front-modules.js --write    refresh the globals and channels of fronts/modules.json

'use strict';

const fs = require('fs');
const path = require('path');

const { readSuites } = require('./e2e-inventory');
const { cycles } = require('./require-graph');
const {
  apiCalls,
  declaredNames,
  definedGlobals,
  requireEdges,
  usedNames,
} = require('./source-scan');
const {
  appPages,
  FRONT_MODULES_FILE,
  frontModules,
  frontModulesOf,
  frontSourceFiles,
  posix,
  workspaces,
} = require('./source-tree');

const ROOT = path.join(__dirname, '..');
const TOP_LAYER = 5;
const SCRIPT = /\.jsx?$/;
const CONTRACT = 'packages/contract/contract.json';

// The .js files the apps' pages load as classic scripts, in load order (the first page's order, then
// what another page adds), paths from root.
function pageScripts(root) {
  const out = [];
  for (const { page } of appPages(root)) {
    const html = path.join(root, page, 'index.html');
    if (!fs.existsSync(html)) continue;
    for (const m of fs.readFileSync(html, 'utf8').matchAll(/<script src="([^"]+)"/g)) {
      const file = posix(path.relative(root, path.resolve(root, page, m[1])));
      if (file.endsWith('.js') && !out.includes(file)) out.push(file);
    }
  }
  return out;
}

function contractMethods(root) {
  const file = path.join(root, CONTRACT);
  if (!fs.existsSync(file)) return new Set();
  return new Set((JSON.parse(fs.readFileSync(file, 'utf8')).entries || []).map((e) => e.method).filter(Boolean));
}

// The front files and the page's globals, as analyse and scripts/dep-map.js globalUseEdges (the layers
// rule, #240) both see them: files (frontSourceFiles), moduleOf { file: its first module of the map, or
// undefined }, scripts (the page scripts in a module, in load order) and definer (global name -> the last
// page script defining it, the one the page sees). `text(file)` reads a file (path from root).
function pageDefiners(root, map, text = (f) => fs.readFileSync(path.join(root, f), 'utf8')) {
  const files = frontSourceFiles(root);
  const moduleOf = {};
  for (const f of files) moduleOf[f] = frontModulesOf(map, f)[0];
  const scripts = pageScripts(root).filter((f) => moduleOf[f]);
  const definer = new Map();
  for (const f of scripts) for (const name of definedGlobals(text(f))) definer.set(name, f);
  return { files, moduleOf, scripts, definer };
}

// { map, files, moduleOf, unmapped, twice, offered: { module: { globals, channels } }, uses: [{ from,
// to, requires, globals }] } (from uses to, modules), filePairs (the uses between files)
function analyse(root, map = frontModules(root)) {
  const texts = {};
  const text = (f) => (texts[f] ??= fs.readFileSync(path.join(root, f), 'utf8'));
  const { files, moduleOf, scripts, definer } = pageDefiners(root, map, text);
  const unmapped = [];
  const twice = [];
  for (const f of files) {
    const names = frontModulesOf(map, f);
    if (!names.length) unmapped.push(f);
    else if (names.length > 1) twice.push({ file: f, names });
  }
  const offered = Object.fromEntries(Object.keys(map.modules).map((m) => [m, { globals: new Set(), channels: new Set() }]));
  const methods = contractMethods(root);
  for (const f of files.filter((x) => SCRIPT.test(x) && moduleOf[x])) {
    for (const c of apiCalls(text(f))) if (methods.has(c)) offered[moduleOf[f]].channels.add(c);
  }
  // every global a page script defines, also one a later script defines again (definer keeps the last)
  for (const f of scripts) for (const name of definedGlobals(text(f))) offered[moduleOf[f]].globals.add(name);
  const fileUses = usesBetweenFiles(root, { files, moduleOf, scripts, definer, text });
  return { map, files, moduleOf, unmapped, twice, offered, uses: usesBetweenModules(fileUses, moduleOf) };
}

// The uses between files of two different modules, one per pair of files (a require wins over a
// global): [{ from, to, kind: 'requires' | 'globals', name }], paths from root; `name` is the first
// global the reading file uses from the defining file (null for a require). A global is read only from
// the page's scripts, skipping a name the reading file declares (declaredNames).
function usesBetweenFiles(root, { files, moduleOf, scripts, definer, text }) {
  const pairs = new Map(); // `${from}\t${to}` (files) -> { from, to, kind, name }
  const front = new Set(files);
  for (const [a, b] of requireEdges(root, files.filter((f) => f.endsWith('.js')).map((f) => path.join(root, f)))) {
    const from = posix(path.relative(root, a));
    const to = posix(path.relative(root, b));
    if (front.has(to) && moduleOf[from] && moduleOf[to] && moduleOf[from] !== moduleOf[to]) pairs.set(`${from}\t${to}`, { from, to, kind: 'requires', name: null });
  }
  for (const f of scripts) {
    const own = declaredNames(text(f));
    for (const name of usedNames(text(f))) {
      const d = definer.get(name);
      if (!d || own.has(name) || moduleOf[d] === moduleOf[f] || pairs.has(`${f}\t${d}`)) continue;
      pairs.set(`${f}\t${d}`, { from: f, to: d, kind: 'globals', name });
    }
  }
  return [...pairs.values()];
}

// The file uses counted per pair of modules: [{ from, to, requires, globals }], by module names.
function usesBetweenModules(fileUses, moduleOf) {
  const byModules = new Map();
  for (const { from, to, kind } of fileUses) {
    const k = `${moduleOf[from]}\t${moduleOf[to]}`;
    if (!byModules.has(k)) byModules.set(k, { from: moduleOf[from], to: moduleOf[to], requires: 0, globals: 0 });
    byModules.get(k)[kind]++;
  }
  return [...byModules.values()].sort((x, y) => x.from.localeCompare(y.from) || x.to.localeCompare(y.to));
}

const sorted = (set) => [...set].sort();
const sameList = (a, b) => JSON.stringify(a || []) === JSON.stringify(b);

function checkFrontModules(root = ROOT) {
  const map = frontModules(root);
  if (!map) return [];
  const facts = analyse(root, map);
  const out = [];
  for (const file of facts.unmapped) out.push({ file, message: `${file} is in no module of ${FRONT_MODULES_FILE}: add it to the \`files\` of the module that holds its screen or part (docs/agents/renderer/loading-and-composition.md)` });
  for (const { file, names } of facts.twice) out.push({ file, message: `${file} is in ${names.length} modules of ${FRONT_MODULES_FILE} (${names.join(', ')}): keep it in one (a \`!glob\` takes it out of a module)` });
  const suites = new Set(readSuites(root).map((s) => `${s.front}/${s.suite}`));
  if (!Number.isInteger(map.screen_layer) || map.screen_layer < 1 || map.screen_layer > TOP_LAYER) out.push({ file: FRONT_MODULES_FILE, message: `${FRONT_MODULES_FILE}: screen_layer (the first layer of the screens, #242) is not a layer from 1 to ${TOP_LAYER}` });
  for (const [name, m] of Object.entries(map.modules)) {
    if (!Number.isInteger(m.layer) || m.layer < 0 || m.layer > TOP_LAYER) out.push({ file: FRONT_MODULES_FILE, message: `${FRONT_MODULES_FILE}: the module ${name} has no layer from 0 to ${TOP_LAYER}` });
    for (const s of m.suites || []) if (!suites.has(s)) out.push({ file: FRONT_MODULES_FILE, message: `${FRONT_MODULES_FILE}: the module ${name} names the suite ${s}, which e2e-suites.json lacks` });
    for (const key of ['globals', 'channels']) {
      if (!sameList(m[key], sorted(facts.offered[name][key]))) out.push({ file: FRONT_MODULES_FILE, message: `${FRONT_MODULES_FILE}: the ${key} of ${name} are not the ones its files define or call: run node scripts/front-modules.js --write` });
    }
  }
  return out;
}

function writeFrontModules(root = ROOT) {
  const map = frontModules(root);
  const { offered } = analyse(root, map);
  for (const [name, m] of Object.entries(map.modules)) {
    m.globals = sorted(offered[name].globals);
    m.channels = sorted(offered[name].channels);
  }
  fs.writeFileSync(path.join(root, FRONT_MODULES_FILE), `${JSON.stringify(map, null, 2)}\n`);
}

// the test files of the front's workspaces and of the repository's test/, paths from root
function testFiles(root) {
  const walk = (dir) => (fs.existsSync(path.join(root, dir)) ? fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(rel);
    return e.name.endsWith('.test.js') ? [rel] : [];
  }) : []);
  return ['test', ...workspaces(root).map((w) => `${w.dir}/test`)].flatMap(walk);
}

function modulesReport(root = ROOT) {
  const facts = analyse(root);
  const { map, moduleOf } = facts;
  const lines = [];
  const say = (...a) => lines.push(a.join(' '));
  const layer = (m) => map.modules[m].layer;
  const files = {};
  for (const f of facts.files) if (moduleOf[f]) (files[moduleOf[f]] ??= []).push(f);
  const tests = {};
  for (const [t, target] of requireEdges(root, testFiles(root).map((f) => path.join(root, f)))) {
    const m = moduleOf[posix(path.relative(root, target))];
    if (m) (tests[m] ??= new Set()).add(t);
  }
  const names = Object.keys(map.modules).sort((a, b) => layer(b) - layer(a) || a.localeCompare(b));
  say(`## front modules (${FRONT_MODULES_FILE}): ${names.length}; ${facts.files.length} files; per module its layer, files, unit tests requiring one of its files, E2E suites`);
  for (const m of names) {
    say(`${layer(m)} ${m}`.padEnd(32), `files=${(files[m] || []).length}`.padEnd(10), `tests=${(tests[m] || new Set()).size}`.padEnd(10), (map.modules[m].suites || []).join(' '));
  }
  if (facts.unmapped.length || facts.twice.length) say(`unmapped: ${facts.unmapped.length}; in two modules: ${facts.twice.length} (npm run check names them)`);

  const total = (u) => u.requires + u.globals;
  const all = facts.uses.reduce((n, u) => n + total(u), 0);
  say(''); say(`## uses per pair of modules (user -> used: requires + globals, one per pair of files): ${facts.uses.length} pairs, ${all} uses`);
  for (const u of facts.uses) say(`${u.from} -> ${u.to}`.padEnd(52), `${u.requires} + ${u.globals}`);

  // Only the uses of a higher layer, read with usedNames + declaredNames: the layers rule of `npm run
  // check` (scripts/layers.js frontAllowed, from globalReads) also refuses the uses within one layer and
  // skips parameters, strings and comments, so its count differs (unifying both: a follow-up of #240).
  const against = facts.uses.filter((u) => layer(u.to) > layer(u.from));
  say(''); say(`## uses against the layers (a module using a module of a higher layer): ${against.reduce((n, u) => n + total(u), 0)} of ${all}`);
  for (const u of against) say(`${u.from} [${layer(u.from)}] -> ${u.to} [${layer(u.to)}]`.padEnd(56), `${u.requires} + ${u.globals}`);

  const found = cycles(facts.uses.map((u) => ({ from: u.from, to: u.to })));
  say(''); say(`## cycles between modules: ${found.length}${found.length ? '' : ' (none)'}`);
  for (const c of found) say(`${c.length} modules:`, c.join(' '));
  return lines.join('\n');
}

if (require.main === module) {
  if (process.argv.includes('--write')) writeFrontModules(ROOT);
  else {
    const problems = checkFrontModules(ROOT);
    for (const p of problems) console.log(p.message);
    console.log(problems.length ? `front-modules: ${problems.length} finding(s)` : 'front-modules: ok');
    process.exitCode = problems.length ? 1 : 0;
  }
}

module.exports = {
  analyse,
  checkFrontModules,
  modulesReport,
  pageDefiners,
  pageScripts,
  writeFrontModules,
};
