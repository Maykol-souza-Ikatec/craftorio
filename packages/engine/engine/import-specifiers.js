// @ts-check
// The module specifiers of a JS/TS text's imports, one rule for every reader: `require('…')`,
// `import('…')`, `import … from '…'` / `export … from '…'` (multi-line too) and `import '…'`.
// affected-tests.js reads the specifiers (the import graph, #212); test-paths.js compares two texts
// apart from them (#495, `edits_tests: paths`: a moved test only changes its import paths).
// No other module: scripts/test.js loads affected-tests.js before the dependencies.

const IMPORT = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\b(?:import|export)\b[^'";]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s+['"]([^'"]+)['"]/g;

// the text with each import's specifier replaced by a marker and its whitespace collapsed (a
// statement Prettier wrapped or unwrapped after a path change reads the same)
/** @param {string} text */
function withoutSpecifiers(text) {
  return String(text).replace(IMPORT, (match, ...groups) => {
    const spec = groups.slice(0, 4).find((g) => g != null);
    const at = match.lastIndexOf(spec);
    return `${match.slice(0, at)}…${match.slice(at + spec.length)}`.replace(/\s+/g, ' ');
  });
}

module.exports = {
  IMPORT,
  withoutSpecifiers,
};
