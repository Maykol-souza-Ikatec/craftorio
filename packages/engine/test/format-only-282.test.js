// #282 the format-only proof of the Style workflow: a style run's diff must change formatting only. A change
// that alters what the code does is a refactor, and the run stops with the reason. Acceptance tests written
// before the code: the module is loaded inside each test.
// Contract assumed by these tests (packages/engine/engine/format-only.js, a pure rule, no git, no model):
// - formatOnly(changes) -> { status: 'pass' | 'fail', reason: string, files: string[] }
//   `changes`: [{ file, before, after }] (the text of each changed file at the base and after the formatter;
//   `before: null` an added file, `after: null` a deleted one).
//   pass: every file's code is the same once formatting is ignored (JavaScript: the code parsed before and
//   after compares equal; another file: the same text once whitespace and line endings are ignored).
//   fail: `files` lists the files whose change is more than formatting, and `reason` names them and says the
//   change is a refactor (or a logic change), not a style change.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../engine/format-only');

test('#282 formatOnly: re-indented JavaScript with new line breaks is formatting only', () => {
  const { formatOnly } = load();
  const before = 'function add(a,b){\nreturn a+b}\nmodule.exports={add}\n';
  const after = 'function add(a, b) {\n    return a + b;\n}\n\nmodule.exports = {\n    add,\n};\n';
  const out = formatOnly([{ file: 'src/add.js', before, after }]);
  assert.equal(out.status, 'pass');
  assert.deepEqual(out.files, []);
});

test('#282 formatOnly: quote style, semicolons and trailing commas are formatting only', () => {
  const { formatOnly } = load();
  const before = "const names = ['a', 'b']\nconsole.log(names.join(', '))\n";
  const after = 'const names = [\n  "a",\n  "b",\n];\nconsole.log(names.join(", "));\n';
  assert.equal(formatOnly([{ file: 'lib/names.js', before, after }]).status, 'pass');
});

test('#282 formatOnly: a changed operator is a logic change: fail, naming the file and calling it a refactor', () => {
  const { formatOnly } = load();
  const before = 'function add(a, b) {\n  return a + b;\n}\n';
  const after = 'function add(a, b) {\n  return a - b;\n}\n';
  const out = formatOnly([
    { file: 'src/ok.js', before: 'let x=1\n', after: 'let x = 1;\n' },
    { file: 'src/add.js', before, after },
  ]);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.files, ['src/add.js']);
  assert.match(out.reason, /src\/add\.js/);
  assert.match(out.reason, /refactor|logic/i);
});

test('#282 formatOnly: a renamed variable or a changed literal is not formatting', () => {
  const { formatOnly } = load();
  const renamed = formatOnly([{ file: 'a.js', before: 'const total = 1;\n', after: 'const sum = 1;\n' }]);
  assert.equal(renamed.status, 'fail');
  const literal = formatOnly([{ file: 'b.js', before: "const label = 'Save';\n", after: "const label = 'Save ';\n" }]);
  assert.equal(literal.status, 'fail');
  assert.deepEqual(literal.files, ['b.js']);
});

test('#282 formatOnly: whitespace and line endings of a file that is not code are formatting only; changed words are not', () => {
  const { formatOnly } = load();
  const spaces = formatOnly([{ file: 'docs/notes.md', before: '# Notes  \r\n\r\nSome   text\r\n', after: '# Notes\n\nSome text\n' }]);
  assert.equal(spaces.status, 'pass');
  const words = formatOnly([{ file: 'docs/notes.md', before: '# Notes\n\nSome text\n', after: '# Notes\n\nOther text\n' }]);
  assert.equal(words.status, 'fail');
  assert.deepEqual(words.files, ['docs/notes.md']);
});

test('#282 formatOnly: an added or a deleted file is not a formatting change', () => {
  const { formatOnly } = load();
  const added = formatOnly([{ file: 'src/new.js', before: null, after: 'module.exports = 1;\n' }]);
  assert.equal(added.status, 'fail');
  assert.deepEqual(added.files, ['src/new.js']);
  const deleted = formatOnly([{ file: 'src/old.js', before: 'module.exports = 1;\n', after: null }]);
  assert.equal(deleted.status, 'fail');
  assert.deepEqual(deleted.files, ['src/old.js']);
});

test('#282 formatOnly: JavaScript that no longer parses after the formatter is not formatting only', () => {
  const { formatOnly } = load();
  const out = formatOnly([{ file: 'src/broken.js', before: 'const a = 1;\n', after: 'const a = ;\n' }]);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.files, ['src/broken.js']);
});
