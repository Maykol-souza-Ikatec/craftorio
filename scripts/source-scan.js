// What a source file says about its neighbours, read by name from its text (moved out of
// scripts/dep-map.js for the front module map, #239): the files it requires (relative or through a
// workspace package, `@craftorio/shared/…`), the window.api methods it calls (`api.<method>(`), the
// page globals a classic script defines (`window.X = …`, a top-level `function X(` or `const X =`)
// the names it uses as a global would be used (`X(`, `X.`, `X?`) and the names it declares itself. Read by scripts/dep-map.js and
// scripts/front-modules.js.

'use strict';

const fs = require('fs');
const path = require('path');

const { withoutComments } = require('@craftorio/engine/engine/source-text');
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

// The text with its comments and the contents of its strings, regex and template literals blanked (a
// template's `${…}` stays code), newlines kept so the offsets keep their lines (#240: a name in a
// comment or a string is no use): the engine's scanner, packages/engine/engine/source-text.js.
const codeOnly = (text) => withoutComments(text, { blankStrings: true });

const NAME = /[A-Za-z_$][\w$]*/g;
// The names a binding pattern binds (`a`, `{ a, b: c, ...d }`, `[a, b = 1]`): not a key before `:`,
// not what a default value after `=` reads.
function boundNames(pattern) {
  const names = [];
  let depth = 0;
  let inDefault = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    if (c === '=' && pattern[i + 1] !== '>') { inDefault = true; continue; }
    if (c === ',' || c === '}' || c === ']') {
      // a `,` at the pattern's own level ends a default value (`{ a = 1, b }`)
      if (inDefault && c === ',' && depth <= 1) inDefault = false;
      // so does a bracket closing an object or array default (`{ a = { x: 1 }, b }`); the pattern's own
      // last bracket (depth 0) does not: what follows it (`{ a = 1 } = {}`) is still a default
      else if (inDefault && c !== ',' && depth === 1) inDefault = false;
      continue;
    }
    if (inDefault) continue;
    if (/[A-Za-z_$]/.test(c) && !/[\w$.]/.test(pattern[i - 1] || '')) {
      const name = pattern.slice(i).match(/^[A-Za-z_$][\w$]*/)[0];
      i += name.length - 1;
      if (!/^\s*:/.test(pattern.slice(i + 1))) names.push(name);
    }
  }
  return names;
}

const NOT_A_FUNCTION = new Set(['if', 'for', 'while', 'switch', 'with', 'return', 'typeof', 'await', 'new', 'in', 'of']);

// The names a script declares itself anywhere (#240): declaredNames, plus the parameters of its
// functions, arrows, methods and catch clauses and the names its destructuring declarations bind. Read
// from codeOnly(text).
function localNames(code) {
  const names = declaredNames(code);
  const add = (list) => list.forEach((n) => names.add(n));
  for (const m of code.matchAll(/\b(?:const|let|var)\s*([{[][^;]*?[}\]])\s*(?:=|of\b|in\b)/g)) add(boundNames(m[1]));
  for (const m of code.matchAll(/\bfunction\b\s*\*?\s*[\w$]*\s*\(([^)]*)\)/g)) add(boundNames(m[1]));
  for (const m of code.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*=>/g)) add(boundNames(m[1]));
  for (const m of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*=>/g)) names.add(m[1]);
  for (const m of code.matchAll(/\bcatch\s*\(([^)]*)\)/g)) add(boundNames(m[1]));
  for (const m of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*\{/g)) if (!NOT_A_FUNCTION.has(m[1])) add(boundNames(m[2]));
  return names;
}

// The page globals a script reads (#240): each name it uses the way usedNames matches it, outside
// comments and strings, that it does not declare itself (localNames) or define (definedGlobals),
// with the line of its first use. → Map name -> line
function globalReads(text) {
  const code = codeOnly(text);
  const own = localNames(code);
  for (const n of definedGlobals(text)) own.add(n);
  for (const m of text.matchAll(/^window\.([A-Za-z_$][\w$]*)\s*=/gm)) own.add(m[1]);
  const reads = new Map();
  for (const m of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)(?=\s*[(.?])/g)) {
    if (own.has(m[1]) || reads.has(m[1])) continue;
    reads.set(m[1], code.slice(0, m.index).split('\n').length);
  }
  return reads;
}

module.exports = {
  apiCalls,
  codeOnly,
  declaredNames,
  definedGlobals,
  globalReads,
  globalUse,
  localNames,
  requireEdges,
  resolveRequire,
  usedNames,
};
