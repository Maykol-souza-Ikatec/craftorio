// Pins how packages/engine/engine/affected-tests.js selects page tests today (#242), before a page
// test reaches the files of the modules it loads: a page script is required by nothing, so a change
// to it reaches only the tests that name its path, never the tests that run it through a harness
// reading index.html. Characterization: the gap is pinned as it is (toast.js selects no page test).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { affectedTests } = require('../../engine/affected-tests');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function write(dir, files) {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
}

function repo(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'affected-page-242-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, 'init', '-q');
  write(dir, files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  return dir;
}

// a page of two scripts, a harness that runs every script index.html lists, a page test through
// the harness and a test that names the backlog script's path
const page = {
  'package.json': '{"name":"fx"}\n',
  'apps/desktop/renderer/index.html': '<script src="../../../packages/kit/toast.js"></script>\n<script src="../../../fronts/build/views/backlog/backlog.js"></script>\n',
  'packages/kit/toast.js': 'function showToast() {}\n',
  'fronts/build/views/backlog/backlog.js': 'function drawBacklog() {}\n',
  'test/page-harness.js': [
    "const fs = require('fs');",
    "const path = require('path');",
    "const PAGE = path.join(__dirname, '..', 'apps', 'desktop', 'renderer');",
    "const html = fs.readFileSync(path.join(PAGE, 'index.html'), 'utf8');",
    'exports.scripts = [...html.matchAll(/<script src="([^"]+)">/g)].map((m) => fs.readFileSync(path.join(PAGE, m[1]), \'utf8\'));',
    '',
  ].join('\n'),
  'test/page.test.js': "require('./page-harness');\n",
  'test/backlog-names.test.js': "const file = 'views/backlog/backlog.js';\n",
};

test('#242 affectedTests: a page script run only through the harness selects no test', (t) => {
  const dir = repo(t, page);
  write(dir, { 'packages/kit/toast.js': 'function showToast(x) {}\n' });
  const sel = affectedTests({ root: dir, base: 'main' });
  assert.equal(sel.mode, 'affected');
  assert.deepEqual(sel.changed, ['packages/kit/toast.js']);
  assert.deepEqual(sel.files, []);
});

test('#242 affectedTests: a page script selects the test that names its path, not the page test running it', (t) => {
  const dir = repo(t, page);
  write(dir, { 'fronts/build/views/backlog/backlog.js': 'function drawBacklog(x) {}\n' });
  const sel = affectedTests({ root: dir, base: 'main' });
  assert.equal(sel.mode, 'affected');
  assert.deepEqual(sel.files, ['test/backlog-names.test.js']);
});

// the real page: the tests that load it through renderer-app-harness.js
const ROOT = path.join(__dirname, '..', '..', '..', '..');
// (the pins of #242 name toast.js themselves, so they are left out)
const usesPageHarness = (rel) => !/-242\.test\.js$/.test(rel) && /renderer-app-harness|agent-chat-page-harness|discovery-board-harness/.test(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

test('#242 affectedTests (this repository): a change to the design kit\'s toast.js selects no page test', () => {
  const sel = affectedTests({ root: ROOT, base: 'HEAD', changed: ['packages/ui-kit/toast.js'] });
  assert.equal(sel.mode, 'affected');
  assert.deepEqual(sel.files.filter(usesPageHarness), []);
});

test('#242 affectedTests (this repository): a change to backlog.js selects only part of the page tests', () => {
  const sel = affectedTests({ root: ROOT, base: 'HEAD', changed: ['fronts/build/views/backlog/backlog.js'] });
  const pageTests = sel.files.filter(usesPageHarness);
  assert.equal(pageTests.length > 0, true);
  assert.equal(pageTests.length < 100, true, `${pageTests.length} page tests`);
});
