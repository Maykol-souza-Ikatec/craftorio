// Source text helpers shared by the static analyses of the code: the layer rule (scripts/layers.js),
// the affected-test selection (affected-tests.js), the paths a test reads (test-reads.js, #695) and the
// page globals a front script reads (scripts/source-scan.js codeOnly, #240).

// A / after an operator, an opening bracket or `return` starts a regex literal.
const REGEX_AFTER = /[(,=:[!&|?{};+\-*%<>~^]|^$|return$/;

const blank = (s) => s.replace(/[^\n]/g, ' ');

// The literals and comments withoutComments steps over: each takes the source, the index of its first
// character and the scan's state, and returns { end, text, prev } (the index after it, what replaces
// it in the output, the `prev` the scan goes on with or undefined to keep it), or null when none starts there.
function commentAt(src, i) {
  const two = src.slice(i, i + 2);
  if (two !== '//' && two !== '/*') return null;
  const close = two === '//' ? src.indexOf('\n', i) : src.indexOf('*/', i + 2);
  const end = close < 0 ? src.length : close + (two === '//' ? 0 : 2);
  return { end, text: blank(src.slice(i, end)), prev: undefined };
}

// blankStrings only: a template literal's text, from its opening ` (or the } closing a `${`) to its
// closing ` or its next `${` (the `${…}` stays code; s.templates keeps the brace depth of each open one).
function templateAt(src, i, s) {
  const c = src[i];
  if (!s.blankStrings || (c !== '`' && !(c === '}' && s.templates[s.templates.length - 1] === s.depth))) return null;
  if (c === '}') s.templates.pop();
  let j = i + 1;
  while (j < src.length && src[j] !== '`' && !(src[j] === '$' && src[j + 1] === '{')) j += src[j] === '\\' ? 2 : 1;
  const open = src[j] === '$';
  if (open) s.templates.push(s.depth);
  const close = open ? '${' : src.slice(j, j + 1);
  return { end: j + close.length, text: c + blank(src.slice(i + 1, j)) + close, prev: open ? '{' : '"' };
}

// a string (or, without blankStrings, a template taken whole): kept, or its contents blanked
function stringAt(src, i, s) {
  const c = src[i];
  if (c !== '\'' && c !== '"' && c !== '`') return null;
  let j = i + 1;
  while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
  const text = s.blankStrings ? c + blank(src.slice(i + 1, j)) + src.slice(j, j + 1) : src.slice(i, j + 1);
  return { end: j + 1, text, prev: '"' };
}

// a regex literal with its flags, blanked
function regexAt(src, i, s) {
  if (src[i] !== '/' || !REGEX_AFTER.test(s.prev)) return null;
  let j = i + 1;
  let cls = false;
  while (j < src.length && (cls || src[j] !== '/') && src[j] !== '\n') {
    if (src[j] === '\\') j++;
    else if (src[j] === '[') cls = true;
    else if (src[j] === ']') cls = false;
    j++;
  }
  j++;
  while (/[a-z]/.test(src[j] || '')) j++;
  return { end: j, text: blank(src.slice(i, j)), prev: '"' };
}

// a character of code: the brace depth and the last word or sign before the next one
function codeChar(s, c) {
  if (c === '{') s.depth++;
  else if (c === '}') s.depth--;
  if (!/\s/.test(c)) s.prev = (/[\w$]/.test(c) && /[\w$]$/.test(s.prev) ? s.prev + c : c).slice(-6);
}

// The source with comments and regex literals blanked (strings and line breaks kept, so targets
// and lines survive). With { blankStrings: true } the contents of strings and template literals are
// blanked too (their quotes and a template's `${…}` code kept): what is left is code only.
function withoutComments(src, { blankStrings = false } = {}) {
  const s = { prev: '', depth: 0, templates: [], blankStrings };
  let out = '';
  let i = 0;
  while (i < src.length) {
    const t = commentAt(src, i) || templateAt(src, i, s) || stringAt(src, i, s) || regexAt(src, i, s);
    if (t) {
      out += t.text;
      i = t.end;
      if (t.prev !== undefined) s.prev = t.prev;
      continue;
    }
    out += src[i];
    codeChar(s, src[i]);
    i++;
  }
  return out;
}

// A text → the same text matching itself literally in a RegExp.
const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Every name the text uses the way a page global is used (`X(`, `X.`, `X?`; not a property, not part of
// another name; moved from scripts/source-scan.js for the front's selection by module, #244).
const usedNames = (text) => new Set([...text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)(?=\s*[(.?])/g)].map((m) => m[1]));

// The names a file declares anywhere with class, const, function, let or var (a local `state` is its
// own, not the page's global `state`; moved from scripts/source-scan.js, #244).
const declaredNames = (text) => new Set([...text.matchAll(/\b(?:class|const|function|let|var)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));

module.exports = {
  declaredNames,
  escapeRegExp,
  usedNames,
  withoutComments,
};
