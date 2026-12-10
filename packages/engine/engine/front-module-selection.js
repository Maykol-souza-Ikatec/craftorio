// @ts-check
// #244 (step 6 of phase 2 of #172): the front's modules (fronts/modules.json) selected by #175's rule, for
// affected-tests.js's `scope: 'module'` (which reads the map, the base's map and the import graph, and
// passes them in: this file reads nothing itself). For each changed front module:
// - its own tests, every test under its `tests` folder, page tests included ("module build/backlog");
// - its direct consumers, one level up only (a module whose source file requires one of its files, or uses
//   one of its `globals` as a page global without declaring it): when its public globals are the same on
//   the base (`entry_hash`, or the `globals` list for a module without an entry) only
//   <tests>/contract.test.js ("contract of base/run-kit: consumer build/run"), else their whole tests
//   ("consumer of base/design-kit: build/run (its public globals changed)");
// - the tests importing a changed file directly, and those reading it from disk (not the page tests
//   loading it: the module rule told those).
// A changed fronts/modules.json whose only changes are the fields the map's check writes from the code
// (entry_hash, globals, channels) is told by the modules' changed files; any other change of it stays a
// seed of the import graph (today's selection), like a file in no front module.

const fs = require('fs');
const path = require('path');
const {
  declaredNames,
  usedNames,
  withoutComments,
} = require('./source-text');

// a module's contract test (#178) and the front's module map (#242), affected-tests.js reads them from here
const CONTRACT_TEST = 'contract.test.js';
const FRONT_MODULES = 'fronts/modules.json';

// What a project without a front map selects: nothing
const noFrontSelection = () => ({ handled: [], modules: [], kept: [], tests: new Map(), note: '' });

// root; graph (affected-tests.js importGraph); changed (the changed files); front (frontModuleOf: moduleOf,
// modules); before / now (the map on the merge base, null when unknown, and on disk); isTest, isSource (not a
// test, helper or fixture), isFront (a changed file this rule tells); readers(f) (the tests reading f from
// disk); testsOf(m) (a module's test files, its slow folder's included: affected-tests.js frontModuleTests) → { handled (the changed files told here), modules, kept (same public globals), tests: Map(<test file>
// → reason), note (for the selection's `why`) }
function frontModuleSelection({ root, graph, changed, front, before, now, isTest, isSource, isFront, readers, testsOf }) {
  const handled = changed.filter(isFront);
  if (changed.includes(FRONT_MODULES) && before && now && sameMapBut(before, now)) handled.push(FRONT_MODULES);
  const modules = [...new Set(handled.filter((f) => f !== FRONT_MODULES).map((f) => front.moduleOf(f).name))].sort();
  const tests = new Map();
  const add = (f, reason) => { if (!tests.has(f) && fs.existsSync(path.join(root, f))) tests.set(f, reason); };
  for (const m of modules) for (const f of testsOf(m)) add(f, `module ${m}`);
  const kept = modules.filter((m) => samePublicGlobals(front.modules[m], before?.modules?.[m]));
  const consumers = frontConsumers(graph, front, modules, before, isSource);
  for (const m of modules) {
    for (const n of [...(consumers.get(m) || [])].sort()) {
      const dir = front.modules[n]?.tests;
      if (kept.includes(m)) { if (dir) add(`${dir}/${CONTRACT_TEST}`, `contract of ${m}: consumer ${n}`); }
      else for (const f of testsOf(n)) add(f, `consumer of ${m}: ${n} (its public globals changed)`);
    }
  }
  for (const f of handled) {
    for (const t of graph.importers.get(f) || []) if (isTest(t)) add(t, `imports ${f}`);
    for (const t of readers(f)) add(t, `reads ${f}`);
  }
  const note = kept.length ? `; same public globals (${FRONT_MODULES}), only the consumers' contract tests: ${kept.join(', ')}` : '';
  return { handled, modules, kept, tests, note };
}

// A module's public globals are the same on the base: its entry's hash (a module with an entry), else its
// `globals` list; a module new on the branch has changed
/** @param {any} now the module on disk @param {any} [was] the module on the base, none when new */
function samePublicGlobals(now = {}, was = null) {
  if (!was) return false;
  if (now.entry || was.entry) return !!now.entry_hash && now.entry_hash === was.entry_hash;
  const list = (g) => JSON.stringify([...(Array.isArray(g) ? g : [])].sort());
  return list(now.globals) === list(was.globals);
}

// Two fronts/modules.json contents that differ at most in the fields the map's check writes from the code
// (entry_hash, globals, channels)
function sameMapBut(a, b) {
  const strip = (map) => JSON.stringify({
    ...map,
    modules: Object.fromEntries(Object.entries(map?.modules || {}).map(([n, m]) => {
      const { entry_hash: _h, globals: _g, channels: _c, ...rest } = m || {};
      return [n, rest];
    })),
  });
  return strip(a) === strip(b);
}

// The direct consumers of the front modules `changedModules` → Map(module → Set of modules): the modules
// whose source files require one of its files, or use one of its globals (`globals` now or on the base map
// `before`) as a page global (usedNames of the code without strings, less the names the file declares)
function frontConsumers(graph, front, changedModules, before, isSource) {
  const wanted = new Set(changedModules);
  const out = new Map();
  const edge = (m, n) => { if (m && n && m !== n && wanted.has(m)) (out.get(m) || out.set(m, new Set()).get(m)).add(n); };
  const user = (f) => (isSource(f) ? front.moduleOf(f)?.name || null : null);
  for (const [dep, by] of graph.importers) {
    const m = front.moduleOf(dep)?.name;
    if (wanted.has(m)) for (const g of by) edge(m, user(g));
  }
  const owner = new Map(); // a changed module's global → the module
  for (const m of changedModules) {
    for (const g of [...(front.modules[m]?.globals || []), ...(before?.modules?.[m]?.globals || [])]) owner.set(g, m);
  }
  if (!owner.size) return out;
  for (const [f, text] of graph.texts) {
    const n = user(f);
    if (!n) continue;
    const code = withoutComments(text, { blankStrings: true });
    const own = declaredNames(code);
    for (const name of usedNames(code)) if (owner.has(name) && !own.has(name)) edge(owner.get(name), n);
  }
  return out;
}

module.exports = {
  CONTRACT_TEST,
  FRONT_MODULES,
  frontModuleSelection,
  noFrontSelection,
  sameMapBut,
  samePublicGlobals,
};
