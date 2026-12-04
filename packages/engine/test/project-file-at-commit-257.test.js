// #257 internals: readProjectFile says whether it read the analysis's version (atCommit), so the file view can
// warn when it shows the working tree instead (no commit, a commit git cannot read the file at).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { readProjectFile } = require('../domains/project/project-file');

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf257-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'a.js'), 'one\ntwo\n');
  git('add', '.');
  git('commit', '-qm', 'first');
  return { dir, commit: git('rev-parse', 'HEAD') };
}

test('#257 readProjectFile: read at the commit → atCommit true', { timeout: 60000 }, async (t) => {
  const { dir, commit } = repo(t);
  const out = await readProjectFile(dir, 'a.js', { commit });
  assert.equal(out.atCommit, true);
});

test('#257 readProjectFile: no commit, or a file git cannot read there → working tree, atCommit false', { timeout: 60000 }, async (t) => {
  const { dir, commit } = repo(t);
  assert.equal((await readProjectFile(dir, 'a.js')).atCommit, false);
  fs.writeFileSync(path.join(dir, 'new.js'), 'x\n');
  const out = await readProjectFile(dir, 'new.js', { commit });
  assert.equal(out.atCommit, false);
  assert.equal(out.text, 'x\n');
  assert.equal(out.changed, false);
});
