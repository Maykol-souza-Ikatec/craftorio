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

const load = () => require('../../engine/format-only');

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

test('#282 formatOnly: TypeScript re-indented around its types is formatting only; a changed operator is not', () => {
  const { formatOnly } = load();
  const before = 'export function add(a:number,b:number):number{\nreturn a+b}\n';
  const after = 'export function add(a: number, b: number): number {\n  return a + b;\n}\n';
  assert.equal(formatOnly([{ file: 'src/add.ts', before, after }]).status, 'pass');
  const logic = formatOnly([{ file: 'src/add.ts', before, after: after.replace('a + b', 'a - b') }]);
  assert.equal(logic.status, 'fail');
  assert.deepEqual(logic.files, ['src/add.ts']);
});

test('#282 formatOnly: whitespace around a TypeScript enum or namespace is formatting only', () => {
  const { formatOnly } = load();
  const enumOut = formatOnly([{ file: 'src/color.ts', before: 'export enum Color {Red,Green}\n', after: 'export enum Color {\n  Red,\n  Green,\n}\n' }]);
  assert.equal(enumOut.status, 'pass', enumOut.reason);
  const ns = formatOnly([{ file: 'src/ns.ts', before: 'namespace N{export const a=1}\n', after: 'namespace N {\n  export const a = 1;\n}\n' }]);
  assert.equal(ns.status, 'pass', ns.reason);
});

test('#282 formatOnly: JSX and TSX: re-indenting is formatting only, a changed text or prop is not', () => {
  const { formatOnly } = load();
  const before = 'const A = () => <div className="a">Hi</div>;\n';
  const after = 'const A = () => (\n  <div className="a">Hi</div>\n);\n';
  for (const file of ['src/a.jsx', 'src/a.tsx']) {
    assert.equal(formatOnly([{ file, before: 'const A = () => <div className="a">Hi</div>;\n', after: 'const A = () =>  <div className="a">Hi</div>;\n' }]).status, 'pass', `${file}: spaces`);
    const text = formatOnly([{ file, before, after: after.replace('Hi', 'Bye') }]);
    assert.equal(text.status, 'fail', `${file}: a changed text`);
    const prop = formatOnly([{ file, before, after: after.replace('"a"', '"b"') }]);
    assert.equal(prop.status, 'fail', `${file}: a changed prop`);
  }
});

test('#282 formatOnly: an indentation change that moves a Python statement out of its block is a logic change', () => {
  const { formatOnly } = load();
  const before = 'def f(x):\n    if x:\n        log(x)\n        return 1\n    return 0\n';
  const after = 'def f(x):\n    if x:\n        log(x)\n    return 1\n    return 0\n';
  const out = formatOnly([{ file: 'app/f.py', before, after }]);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.files, ['app/f.py']);
});

test('#282 formatOnly: trailing blanks and line endings of a Python file are formatting only', () => {
  const { formatOnly } = load();
  const out = formatOnly([{ file: 'app/f.py', before: 'def f(x):  \r\n    return x\r\n', after: 'def f(x):\n    return x\n' }]);
  assert.equal(out.status, 'pass');
});

test('#282 formatOnly: JavaScript that no longer parses after the formatter is not formatting only', () => {
  const { formatOnly } = load();
  const out = formatOnly([{ file: 'src/broken.js', before: 'const a = 1;\n', after: 'const a = ;\n' }]);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.files, ['src/broken.js']);
});
