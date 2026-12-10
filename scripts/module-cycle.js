// The ratchet on the engine's module cycle (#536, #177): the requires between the modules of the module map
// (packages/engine/modules.json, scripts/layers.js moduleMap) that sit in a cycle of modules are frozen in
// scripts/module-cycle-edges.json, one `<from> -> <to>` pair of modules per line, sorted. The domains have no
// layer order between them yet, so the cycle cannot be broken at once; until a later initiative does, it may
// not grow: a require that adds a pair to a cycle fails (naming the file and line), and a listed pair that
// no longer sits in a cycle must leave the list. The list may only shrink.
//
//   node scripts/module-cycle.js            the module cycles and their edges (the measure #177 is judged by), the
//                                           files and lines behind each pair; exit 1 when the ratchet fails
//   node scripts/module-cycle.js --json     the same as JSON
//   node scripts/module-cycle.js --write    rewrites the list from the tree, only when that shrinks it

const fs = require('fs');
const path = require('path');
const { moduleMap, requireGraph } = require('./layers');
const { cycles } = require('./require-graph');

const ROOT = path.join(__dirname, '..');
const EDGES_FILE = 'scripts/module-cycle-edges.json';

// { cycles: [[module]], edges: { '<from> -> <to>': [{ from, to, line }] } }: the module cycles of the tree and,
// per pair of modules inside one, the requires behind it. `graph`: the file requires to read (a test's).
function moduleCycles(root = ROOT, graph = null) {
  const { moduleLookup } = require('@craftorio/engine/engine/affected-tests');
  const lookup = moduleLookup(moduleMap(root).modules) || (() => null);
  const pairs = {};
  for (const e of graph || requireGraph(root)) {
    const a = lookup(e.from);
    const b = lookup(e.to);
    if (a && b && a !== b) (pairs[`${a} -> ${b}`] ||= []).push(e);
  }
  const found = cycles(Object.keys(pairs).map((k) => { const [from, to] = k.split(' -> '); return { from, to }; }));
  const inCycle = (m) => found.find((c) => c.includes(m));
  const edges = {};
  for (const key of Object.keys(pairs).sort()) {
    const [a, b] = key.split(' -> ');
    const cycle = inCycle(a);
    if (cycle && cycle.includes(b)) edges[key] = pairs[key];
  }
  return { cycles: found, edges };
}

function readFrozen(root = ROOT) {
  const file = path.join(root, EDGES_FILE);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
}

// Problems [{ file, line, kind, message }]: 'cycle-edge' for a pair in a cycle that is not listed (one per
// require behind it), 'leave-list' (line 0) for a listed pair that is no longer in a cycle.
// `frozen`: the list to compare with (a test's).
function checkModuleCycle({ root = ROOT, frozen = null, graph = null } = {}) {
  const list = frozen || readFrozen(root);
  const { edges } = moduleCycles(root, graph);
  const problems = [];
  for (const [pair, requires] of Object.entries(edges)) {
    if (list.includes(pair)) continue;
    for (const r of requires) {
      problems.push({
        file: r.from,
        line: r.line,
        kind: 'cycle-edge',
        message: `${r.from}:${r.line} requires ${r.to} (${pair}), a new edge in the module cycle: move what both modules use into a lower module (the cycle is frozen in ${EDGES_FILE}, it may only shrink)`,
      });
    }
  }
  for (const pair of list) {
    if (pair in edges) continue;
    problems.push({
      file: EDGES_FILE,
      line: 0,
      kind: 'leave-list',
      message: `${pair} is listed in ${EDGES_FILE} but is no longer an edge of a module cycle: remove it from the list`,
    });
  }
  return problems;
}

const render = (list) => `${JSON.stringify([...list].sort(), null, 2)}\n`;

function report(root = ROOT) {
  const { cycles: found, edges } = moduleCycles(root);
  const lines = [];
  for (const c of found) lines.push(`cycle of ${c.length} modules: ${c.join(', ')}`);
  for (const [pair, requires] of Object.entries(edges)) lines.push(`  ${pair} (${requires.length} requires)`);
  lines.push(`${found.length} module cycle(s), ${Object.keys(edges).length} edges inside them`);
  return lines;
}

module.exports = {
  checkModuleCycle,
  EDGES_FILE,
  moduleCycles,
  readFrozen,
  render,
};

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv.includes('--write')) {
    const now = Object.keys(moduleCycles().edges);
    const old = readFrozen();
    const added = now.filter((p) => !old.includes(p));
    if (old.length && added.length) {
      console.log(`refused: ${added.length} edge(s) would be added (${added.join('; ')}): the list may only shrink`);
      process.exit(1);
    }
    fs.writeFileSync(path.join(ROOT, EDGES_FILE), render(now));
    console.log(`wrote ${EDGES_FILE}: ${now.length} edges`);
    process.exit(0);
  }
  if (argv.includes('--json')) {
    const { cycles: found, edges } = moduleCycles();
    console.log(JSON.stringify({ cycles: found, edges: Object.fromEntries(Object.entries(edges).map(([k, v]) => [k, v.length])) }, null, 2));
  } else {
    for (const l of report()) console.log(l);
  }
  const problems = checkModuleCycle();
  for (const p of problems) console.log(`${p.kind}: ${p.message}`);
  process.exit(problems.length ? 1 : 0);
}
