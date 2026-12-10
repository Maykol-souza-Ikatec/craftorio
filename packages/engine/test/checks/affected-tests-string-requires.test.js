// packages/engine/engine/affected-tests.js (#537): the import graph counts real imports only. A
// `require('…')`, `import('…')`, `import … from '…'`, `export … from '…'` or `import '…'` written
// inside a string or a template literal (a test fixture that writes a small source file as a
// string) adds no edge; the same statements written as code still do, multi-line ones included.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { affectedTests } = require('../../engine/affected-tests');
const { importSpecifiers } = require('../../engine/import-specifiers');
const { withoutComments } = require('../../engine/source-text');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function write(dir, files) {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
}

// A git project on `main` with one commit holding `files`.
function repo(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'affected-string-requires-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, 'init', '-q');
  write(dir, files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  return dir;
}

// src/leaf.js changes in every case; test/leaf.test.js imports it for real, so the only reason to
// select another test file is an import edge.
const base = {
  'package.json': '{"name":"fx"}\n',
  'src/leaf.js': 'exports.leaf = 1;\n',
  'src/other.js': 'exports.other = 1;\n',
  'test/leaf.test.js': "const { leaf } = require('../src/leaf');\n",
};
const changeLeaf = (dir) => write(dir, { 'src/leaf.js': 'exports.leaf = 2;\n' });

test('affectedTests: requires inside single-, double-quoted and template strings add no edge', (t) => {
  const dir = repo(t, {
    ...base,
    'test/double.test.js': "require('../src/other');\nconst src = \"const { leaf } = require('../src/leaf');\\n\";\n",
    'test/single.test.js': "require('../src/other');\nconst src = 'const { leaf } = require(\"../src/leaf\");\\n';\n",
    'test/template.test.js': "require('../src/other');\nconst src = `const { leaf } = require('../src/leaf');\n`;\n",
    'test/dynamic.test.js': "require('../src/other');\nconst src = \"const m = import('../src/leaf');\";\n",
    'test/import-from.test.js': "require('../src/other');\nconst src = `import { leaf } from '../src/leaf';\n`;\n",
    'test/export-from.test.js': "require('../src/other');\nconst src = \"export { leaf } from '../src/leaf';\";\n",
    'test/bare-import.test.js': "require('../src/other');\nconst src = \"import '../src/leaf';\";\n",
  });
  changeLeaf(dir);
  const sel = affectedTests({ root: dir, base: 'main' });
  assert.equal(sel.mode, 'affected');
  assert.deepEqual(sel.files, ['test/leaf.test.js']);
});

test('affectedTests: the same imports written as code add their edge (multi-line ones too)', (t) => {
  const dir = repo(t, {
    ...base,
    'test/require.test.js': "const { leaf } = require(\n  '../src/leaf'\n);\n",
    'test/dynamic.test.js': "const m = import('../src/leaf');\n",
    'test/import-from.test.js': "import {\n  leaf,\n} from '../src/leaf';\n",
    'test/export-from.test.js': "export { leaf } from '../src/leaf';\n",
    'test/bare-import.test.js': "import '../src/leaf';\n",
    'test/unrelated.test.js': "require('../src/other');\n",
  });
  changeLeaf(dir);
  const sel = affectedTests({ root: dir, base: 'main' });
  assert.deepEqual(sel.files, [
    'test/bare-import.test.js',
    'test/dynamic.test.js',
    'test/export-from.test.js',
    'test/import-from.test.js',
    'test/leaf.test.js',
    'test/require.test.js',
  ]);
});

test('affectedTests: a string that is the argument of a real require still counts, next to a fixture string', (t) => {
  const dir = repo(t, {
    ...base,
    'test/both.test.js': "const src = \"require('../src/other');\";\nconst { leaf } = require(\"../src/leaf\");\n",
  });
  write(dir, { 'src/other.js': 'exports.other = 2;\n' });
  const other = affectedTests({ root: dir, base: 'main' });
  assert.deepEqual(other.files, [], 'other.js is only required inside a string');
  changeLeaf(dir);
  const leaf = affectedTests({ root: dir, base: 'main' });
  assert.deepEqual(leaf.files, ['test/both.test.js', 'test/leaf.test.js']);
});

test('importSpecifiers: code inside a template literal\'s ${…} still imports; text around it does not', () => {
  const text = "const a = `require('./text') ${require('./code')} import x from './more'`;\n";
  assert.deepEqual(importSpecifiers(text), ['./code']);
});

test('importSpecifiers: an export whose "from" sits inside a later template literal is no import', () => {
  const text = "export const SRC = `import a from './b'`;\nimport c from './c';\n";
  assert.deepEqual(importSpecifiers(text), ['./c']);
});

test('importSpecifiers: a quote inside a comment does not hide the next import (on a text without comments)', () => {
  const text = "// it's a comment\nconst x = require('./x');\n/* don't */ import y from './y';\n";
  assert.deepEqual(importSpecifiers(withoutComments(text)), ['./x', './y']);
});
