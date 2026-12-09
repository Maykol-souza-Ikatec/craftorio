// The require graph of the sources (issue #345, moved out of scripts/layers.js for #173): every
// require of a source file (scripts/source-tree.js sourceFiles) that names another file of the
// repository, relative or through a workspace package (`@craftorio/shared/…`, resolved to its
// file), lazy ones (inside a function) included, comments skipped; and the cycles of a graph.
// Read by the layering rule (scripts/layers.js), the one place that checks directions.

const fs = require('fs');
const path = require('path');
const { withoutComments } = require('@craftorio/engine/engine/source-text');
const { resolvePackagePath, sourceFiles } = require('./source-tree');

const posix = (p) => p.split(path.sep).join('/');

// A require's target file: a relative spec from the requiring file, or a workspace package's path
// (`@craftorio/shared/i18n` → packages/shared/i18n.js); null for an npm package or a missing file.
function resolveLocal(root, fromAbs, target) {
  const pkgPath = target.startsWith('.') ? null : resolvePackagePath(root, target);
  if (!target.startsWith('.') && !pkgPath) return null;
  const base = pkgPath ? path.join(root, pkgPath) : path.resolve(path.dirname(fromAbs), target);
  for (const p of [base, `${base}.js`, path.join(base, 'index.js')]) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  return null;
}

// Every require of a source file that names another .js file of the repository: [{ from, to, line }],
// paths from root.
function requireGraph(root) {
  const edges = [];
  for (const rel of sourceFiles(root)) {
    const abs = path.join(root, rel);
    const code = withoutComments(fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n'));
    for (const m of code.matchAll(/\brequire\(\s*(['"])([^'"]*)\1\s*\)/g)) {
      const to = resolveLocal(root, abs, m[2]);
      if (!to || !to.endsWith('.js')) continue;
      edges.push({ from: rel, to: posix(path.relative(root, to)), line: code.slice(0, m.index).split('\n').length });
    }
  }
  return edges;
}

// Strongly connected components of two nodes or more (or a node requiring itself), sorted, of the
// edges [{ from, to }].
function cycles(edges) {
  const deps = {};
  for (const e of edges) (deps[e.from] ||= []).push(e.to);
  const index = {};
  const low = {};
  const stack = [];
  const onStack = new Set();
  const found = [];
  let next = 0;
  const visit = (f) => {
    index[f] = low[f] = next++;
    stack.push(f);
    onStack.add(f);
    for (const d of deps[f] || []) {
      if (!(d in index)) { visit(d); low[f] = Math.min(low[f], low[d]); } else if (onStack.has(d)) low[f] = Math.min(low[f], index[d]);
    }
    if (low[f] !== index[f]) return;
    const comp = [];
    let x;
    do { x = stack.pop(); onStack.delete(x); comp.push(x); } while (x !== f);
    if (comp.length > 1 || (deps[f] || []).includes(f)) found.push(comp.sort());
  };
  for (const f of Object.keys(deps).sort()) if (!(f in index)) visit(f);
  return found;
}

module.exports = {
  cycles,
  requireGraph,
  resolveLocal,
};
