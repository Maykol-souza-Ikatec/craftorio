// #257 internals: readProjectFile says whether it read the analysis's version (atCommit), so the file view can
// warn when it shows the working tree instead (no commit, a commit git cannot read the file at).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { readProjectFile } = require('../../domains/project/project-file');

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

test('#257 readProjectFile: a working tree in CRLF against a commit in LF is not "changed"; the text is the commit\'s', { timeout: 60000 }, async (t) => {
  const { dir, commit } = repo(t);
  fs.writeFileSync(path.join(dir, 'a.js'), 'one\r\ntwo\r\n');
  const out = await readProjectFile(dir, 'a.js', { commit });
  assert.equal(out.changed, false);
  assert.equal(out.text, 'one\ntwo\n');
  fs.writeFileSync(path.join(dir, 'a.js'), 'one\r\nTWO\r\n');
  assert.equal((await readProjectFile(dir, 'a.js', { commit })).changed, true, 'a real change still counts');
});

test('#257 readProjectFile: a commit that is no hexadecimal sha is never passed to git → working tree, atCommit false', { timeout: 60000 }, async (t) => {
  const { dir } = repo(t);
  fs.writeFileSync(path.join(dir, 'a.js'), 'now\n');
  for (const commit of ['HEAD', '--output=leak.txt', 'zzzzzzz', 'abc']) {
    const out = await readProjectFile(dir, 'a.js', { commit });
    assert.equal(out.atCommit, false, `commit ${commit}`);
    assert.equal(out.text, 'now\n', `commit ${commit}`);
    assert.equal(out.changed, false, `commit ${commit}`);
  }
  assert.equal(fs.existsSync(path.join(dir, 'leak.txt')), false, 'no git option slipped through');
});

test('#257 readProjectFile: a symlink inside the folder that leads out of it is refused', { timeout: 60000 }, async (t) => {
  const { dir, commit } = repo(t);
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf257-out-'));
  t.after(() => fs.rmSync(outsideDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'secret\n');
  try {
    fs.symlinkSync(path.join(outsideDir, 'secret.txt'), path.join(dir, 'link.txt'));
  } catch (e) {
    t.skip(`symlinks unavailable here: ${e.code}`);
    return;
  }
  await assert.rejects(readProjectFile(dir, 'link.txt', { commit }), (e) => e.outside === true);
});

test('#257 readProjectFile: a folder of the project is not a file', { timeout: 60000 }, async (t) => {
  const { dir, commit } = repo(t);
  fs.mkdirSync(path.join(dir, 'src'));
  await assert.rejects(readProjectFile(dir, 'src', { commit }), /Not a file/);
});
