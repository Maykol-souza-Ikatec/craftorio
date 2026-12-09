// What a source file says about its neighbours, read by name from its text (moved out of
// scripts/dep-map.js for the front module map, #239): the files it requires (relative or through a
// workspace package, `@craftorio/shared/…`), the window.api methods it calls (`api.<method>(`), the
// page globals a classic script defines (`window.X = …`, a top-level `function X(` or `const X =`)
// the names it uses as a global would be used (`X(`, `X.`, `X?`) and the names it declares itself. Read by scripts/dep-map.js and
// scripts/front-modules.js.

'use strict';

const fs = require('fs');
const path = require('path');

const { resolvePackagePath } = require('./source-tree');

// The .js file a require names, from the file `from` (absolute), or null (an npm package, a missing file).
function resolveRequire(root, from, spec) {
  if (!spec.startsWith('.')) {
    const pkgPath = resolvePackagePath(root, spec);
    return pkgPath ? resolveRequire(root, path.join(root, 'x.js'), `./${pkgPath}`) : null;
  }
  let target = path.resolve(path.dirname(from), spec);
  if (!target.endsWith('.js')) {
    if (fs.existsSync(`${target}.js`)) target += '.js';
    else if (fs.existsSync(path.join(target, 'index.js'))) target = path.join(target, 'index.js');
  }
  return fs.existsSync(target) && target.endsWith('.js') ? target : null;
}

// [[from, to]] absolute paths, for every require of `files` (absolute) that names a .js file.
function requireEdges(root, files) {
  const out = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/require\(\s*['"]((?:\.{1,2}\/|@)[^'"]+)['"]\s*\)/g)) {
      const t = resolveRequire(root, f, m[1]);
      if (t) out.push([f, t]);
    }
  }
  return out;
}

const apiCalls = (text) => new Set([...text.matchAll(/\bapi\.([A-Za-z0-9_]+)\s*\(/g)].map((m) => m[1]));

// The globals a classic script defines, in this order: `window.X =`, top-level functions, top-level consts.
function definedGlobals(text) {
  return [
    ...[...text.matchAll(/^window\.([A-Za-z_$][\w$]*)\s*=/gm)].map((m) => m[1]),
    ...[...text.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map((m) => m[1]),
    ...[...text.matchAll(/^const\s+([A-Za-z_$][\w$]*)\s*=/gm)].map((m) => m[1]),
  ];
}

// A RegExp matching a use of the global `name` (not a property, not part of another name).
const globalUse = (name) => new RegExp(`(?<![\\w$.])${name.split('$').join('\\$')}(?=\\s*[(.?])`);

// Every name the text uses the way globalUse matches it, at once.
const usedNames = (text) => new Set([...text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)(?=\s*[(.?])/g)].map((m) => m[1]));

// The names a file declares anywhere with class, const, function, let or var (a local `state` is its
// own, not the page's global `state`; moved from scripts/front-modules.js).
const declaredNames = (text) => new Set([...text.matchAll(/\b(?:class|const|function|let|var)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));

module.exports = {
  apiCalls,
  declaredNames,
  definedGlobals,
  globalUse,
  requireEdges,
  resolveRequire,
  usedNames,
};
