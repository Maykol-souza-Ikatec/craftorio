// Every screen file is in some E2E suite's `sources` (#505): a file under fronts/<id>/views/ that no
// suite of e2e-suites.json names selects no screen suite when it changes (scripts/e2e-screens.js), so
// a change to it runs only the smoke set. `npm run check` (rule `e2e-screen-files`) names each such
// file: add it to the `sources` of the suite of its screen (or a new suite). A repository without
// e2e-suites.json, or without fronts/*/views/, has nothing to check.
// → [{ file, message }]; screenFiles(root) → the files under fronts/*/views/, forward slashes, sorted

const fs = require('fs');
const path = require('path');
const { globToRegExp } = require('@craftorio/shared/globs');
const { readSuites } = require('./e2e-inventory');

function walk(dir, base, out) {
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = `${base}/${e.name}`;
    if (e.isDirectory()) walk(dir, rel, out);
    else out.push(rel);
  }
  return out;
}

function screenFiles(root) {
  const fronts = path.join(root, 'fronts');
  if (!fs.existsSync(fronts)) return [];
  const out = [];
  for (const f of fs.readdirSync(fronts, { withFileTypes: true })) {
    if (f.isDirectory() && fs.existsSync(path.join(fronts, f.name, 'views'))) walk(root, `fronts/${f.name}/views`, out);
  }
  return out.sort();
}

function checkE2eScreenFiles(root) {
  if (!fs.existsSync(path.join(root, 'e2e-suites.json'))) return [];
  const res = readSuites(root).flatMap((s) => (s.sources || []).map((g) => globToRegExp(g)));
  return screenFiles(root)
    .filter((file) => !res.some((re) => re.test(file)))
    .map((file) => ({ file, message: `${file}: is in no suite's "sources" in e2e-suites.json: add it to the suite of its screen, so a change to it selects that suite` }));
}

module.exports = { checkE2eScreenFiles, screenFiles };
