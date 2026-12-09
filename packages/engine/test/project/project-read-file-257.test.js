// #257 acceptance: project:readFile (renderer method readProjectFile(projectId, file, { commit })), the
// read-only file view's source (#256's modal, opened from a Quality finding's `path:lines`). Written before
// the code, over the whole service in a simulation (test/service/helpers.js makeService) with a project on a
// throwaway git repository of the test.
// The contract: { file, text, changed, missing? }. `text` is the file at `commit` when given (so the analysis's
// line ranges match), `changed` says whether the working-tree file differs from that commit's, `missing: true`
// when the file is no longer in the project folder. A path outside the project folder rejects.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeService } = require('../service/helpers');

const COMMITTED = 'const a = 1;\nconst b = 2;\nconst c = 3;\nmodule.exports = { a, b, c };\n';

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  return dir;
}

// a repository with src/a.js committed once: { dir, commit }
function repoWith(t) {
  const dir = tmp(t, 'read-file-257-repo-');
  const cfgDir = tmp(t, 'read-file-257-gitcfg-');
  const cfg = path.join(cfgDir, 'config');
  fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'a.js'), COMMITTED);
  git('add', '.');
  git('commit', '-q', '-m', 'first');
  return { dir, commit: git('rev-parse', 'HEAD') };
}

async function projectOn(t) {
  const { api } = makeService(t);
  const repo = repoWith(t);
  const p = await api['projects:create']({ name: 'read-file', folder: repo.dir });
  return { api, repo, projectId: p.id };
}

// the channel, checked to exist first (a missing channel fails the test, it never "rejects" by accident)
function readFile(api, params) {
  const fn = api['project:readFile'];
  assert.equal(typeof fn, 'function', 'the service has a project:readFile channel');
  return Promise.resolve().then(() => fn(params));
}

test('#257 project:readFile: an unchanged file reads as committed, changed false', { timeout: 60000 }, async (t) => {
  const { api, repo, projectId } = await projectOn(t);
  const out = await readFile(api, { projectId, file: 'src/a.js', commit: repo.commit });
  assert.equal(out.text, COMMITTED);
  assert.equal(out.changed, false);
  assert.equal(!!out.missing, false);
});

test('#257 project:readFile: a file modified since the commit reads as committed, changed true', { timeout: 60000 }, async (t) => {
  const { api, repo, projectId } = await projectOn(t);
  fs.writeFileSync(path.join(repo.dir, 'src', 'a.js'), `// a new first line\n${COMMITTED}const d = 4;\n`);
  const out = await readFile(api, { projectId, file: 'src/a.js', commit: repo.commit });
  assert.equal(out.text, COMMITTED, 'the analysis commit\'s content, so its line ranges match');
  assert.equal(out.changed, true);
  assert.equal(!!out.missing, false);
});

test('#257 project:readFile: a file deleted from the project folder reads as missing', { timeout: 60000 }, async (t) => {
  const { api, repo, projectId } = await projectOn(t);
  fs.rmSync(path.join(repo.dir, 'src', 'a.js'));
  const out = await readFile(api, { projectId, file: 'src/a.js', commit: repo.commit });
  assert.equal(out.missing, true);
});

test('#257 project:readFile: a relative path leaving the project folder rejects', { timeout: 60000 }, async (t) => {
  const { api, repo, projectId } = await projectOn(t);
  fs.writeFileSync(path.join(path.dirname(repo.dir), `outside-257-${path.basename(repo.dir)}.txt`), 'secret\n');
  t.after(() => fs.rmSync(path.join(path.dirname(repo.dir), `outside-257-${path.basename(repo.dir)}.txt`), { force: true }));
  assert.equal(typeof api['project:readFile'], 'function', 'the service has a project:readFile channel');
  await assert.rejects(readFile(api, { projectId, file: `../outside-257-${path.basename(repo.dir)}.txt`, commit: repo.commit }));
  await assert.rejects(readFile(api, { projectId, file: '../outside.txt', commit: repo.commit }));
});

test('#257 project:readFile: an absolute path outside the project folder rejects', { timeout: 60000 }, async (t) => {
  const { api, repo, projectId } = await projectOn(t);
  const elsewhere = tmp(t, 'read-file-257-elsewhere-');
  const file = path.join(elsewhere, 'other.js');
  fs.writeFileSync(file, 'secret\n');
  assert.equal(typeof api['project:readFile'], 'function', 'the service has a project:readFile channel');
  await assert.rejects(readFile(api, { projectId, file, commit: repo.commit }));
  await assert.rejects(readFile(api, { projectId, file }));
});
