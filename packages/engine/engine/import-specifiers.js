// @ts-check
// The module specifiers of a JS/TS text's imports, one rule for every reader: `require('…')`,
// `import('…')`, `import … from '…'` / `export … from '…'` (multi-line too) and `import '…'`.
// affected-tests.js reads the specifiers (the import graph, #212) with importSpecifiers, which keeps
// the real imports only: one written inside a string or a template literal (a test fixture that
// writes a small source file as a string) is text, not an edge (#537). test-paths.js compares two
// texts apart from them (#495, `edits_tests: paths`: a moved test only changes its import paths).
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

// The string literals of a text without comments (source-text.js withoutComments) → [start, end)
// spans, quotes included. A template literal's `${…}` is code: its text before and after are
// spans of their own.
/** @param {string} text @returns {Array<[number, number]>} */
function stringSpans(text) {
  /** @type {Array<[number, number]>} */
  const spans = [];
  const depths = []; // the brace depth outside each open `${`
  let depth = 0;
  let start = -1; // where the template text being read began, -1 in code
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (start >= 0) {
      if (c === '\\') i += 2;
      else if (c === '`') { spans.push([start, i + 1]); start = -1; i++; }
      else if (c === '$' && text[i + 1] === '{') { spans.push([start, i]); start = -1; depths.push(depth); depth = 0; i += 2; }
      else i++;
      continue;
    }
    if (c === '\'' || c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      spans.push([i, Math.min(j + 1, text.length)]);
      i = j + 1;
      continue;
    }
    if (c === '`') start = i;
    else if (c === '{') depth++;
    else if (c === '}' && depth === 0 && depths.length) { depth = depths.pop() || 0; start = i; }
    else if (c === '}') depth--;
    i++;
  }
  if (start >= 0) spans.push([start, text.length]);
  return spans;
}

// The specifiers of a text's real imports, in order: the statement starts in code and its
// specifier is a string literal of its own (not text inside a string or a template literal).
// `text` is a source without comments (source-text.js withoutComments).
/** @param {string} text @returns {string[]} */
function importSpecifiers(text) {
  const src = String(text);
  const spans = stringSpans(src);
  const starts = new Set(spans.map(([s]) => s));
  let k = 0;
  // spans are sorted and the matches come in order: one pointer serves every lookup
  const inString = (/** @type {number} */ at) => {
    while (k < spans.length && spans[k][1] <= at) k++;
    return k < spans.length && spans[k][0] <= at;
  };
  const re = new RegExp(IMPORT.source, 'gd');
  const out = [];
  let m;
  while ((m = re.exec(src))) {
    const g = [1, 2, 3, 4].find((n) => m?.[n] != null) || 0;
    const quote = (m.indices?.[g]?.[0] ?? 0) - 1;
    if (inString(m.index) || !starts.has(quote)) { re.lastIndex = m.index + 1; continue; }
    out.push(m[g]);
  }
  return out;
}

module.exports = {
  IMPORT,
  importSpecifiers,
  withoutSpecifiers,
};
