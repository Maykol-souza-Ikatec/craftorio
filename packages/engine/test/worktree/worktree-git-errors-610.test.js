// #610: the error a failing git command raises (git() in packages/engine/engine/worktree.js) names
// the git command past the `-c key=value` pairs in front of it (identityArgs), and keeps git's own
// stderr lines over the warnings Git for Windows' bash prints first (no /tmp); a stderr made only
// of such warnings is kept whole; a hook planted in the repository never runs. Throwaway repositories
// from test/worktree-helpers.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { git, gitStderr } = require('../../engine/worktree');
const { fixture, git: gitSync } = require('../worktree-helpers');

const failure = (p) => p.then(() => assert.fail('the git command should fail'), (e) => String(e.message));

function hook(repo, name, body) {
  const hooks = path.resolve(repo, gitSync(repo, 'rev-parse', '--git-path', 'hooks'));
  fs.mkdirSync(hooks, { recursive: true });
  fs.writeFileSync(path.join(hooks, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

function stage(repo) {
  fs.writeFileSync(path.join(repo, 'new.txt'), 'new\n');
  gitSync(repo, 'add', 'new.txt');
}

const WARNING = 'bash.exe: warning: could not find /tmp, please create!';

test('#610 git: an error with -c pairs in front names the git command, not -c', async (t) => {
  const f = fixture(t);
  const msg = await failure(git(['-c', 'user.name=Craftorio', '-c', 'user.email=orchestrator@localhost', 'rev-parse', '--verify', 'refs/heads/no-such-branch'], f.repo));
  assert.match(msg, /^git rev-parse failed: /);
  assert.doesNotMatch(msg, /git -c failed/);
});

test('#610 git: an error without -c pairs names its first argument, as before', async (t) => {
  const f = fixture(t);
  const msg = await failure(git(['rev-parse', '--verify', 'refs/heads/no-such-branch'], f.repo));
  assert.match(msg, /^git rev-parse failed: /);
});

// a hook planted in the repository no longer runs in the engine's git (engine-git.js), so the stderr
// filter is checked on its own (a shell warning can still come from git's helpers on Windows)
test('#610 gitStderr: a shell warning before git\'s own line is dropped; the line that says why stays', () => {
  const msg = gitStderr(`${WARNING}\nthe hook says no\n`);
  assert.equal(msg, 'the hook says no');
});

test('#610 gitStderr: a stderr made only of shell warnings is kept whole', () => {
  assert.equal(gitStderr(`${WARNING}\n`), WARNING);
});

test('git: a pre-commit hook planted in the repository never runs in the engine\'s git', async (t) => {
  const f = fixture(t);
  hook(f.repo, 'pre-commit', `echo "${WARNING}" >&2\necho "the hook says no" >&2\nexit 1`);
  stage(f.repo);
  await git(['-c', 'user.name=x', '-c', 'user.email=x@localhost', 'commit', '-q', '-m', 'not blocked'], f.repo);
  assert.equal(gitSync(f.repo, 'log', '-1', '--format=%s'), 'not blocked');
});
