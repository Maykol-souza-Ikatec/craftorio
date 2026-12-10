// #198: a Remote run whose origin cannot push over HTTPS while SSH can fails its preflight naming the repair:
// "Switch to SSH" and the SSH URL (packages/engine/engine/run/checkout.js methods.checkPush, which reads
// checkPushAccess's switchToSsh). Acceptance tests written before the code.
//
// The interface these tests assume:
// - checkPushAccess(dir, { run: git }) answers switchToSsh: { url } when the HTTPS origin's push dry-run fails for
//   want of credentials and `git ls-remote <git@host:path.git>` (the SSH probe, run in the clone's folder) works;
//   checkPush's error then names "Switch to SSH" and that URL.
// No network, real git (as test/run-kernel/checkout-push-check-79.test.js): origin is https://github.com/acme/widgets.git;
// its pushes go (url.<…>.pushInsteadOf) to a local HTTP server that answers 401, so git fails as without
// credentials ("could not read Username"); the SSH URL git@github.com:acme/widgets.git is redirected
// (url.<…>.insteadOf) to a local bare repository (SSH works) or to a folder that does not exist (SSH fails).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { commit, git, scratch } = require('../worktree-helpers');

const checkout = () => require('../../engine/run/checkout');

const ORIGIN = 'https://github.com/acme/widgets.git';
const SSH = 'git@github.com:acme/widgets.git';

// git asks no one: no askpass program, no proxy for the local server
function quietGitEnv(t) {
  const saved = {};
  for (const k of ['GIT_ASKPASS', 'SSH_ASKPASS', 'http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY']) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  t.after(() => { for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v; });
}

// an HTTP server that refuses every request without credentials (401): git's push says "could not read Username"
function refusingServer(t) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="git"' });
      res.end();
    });
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
    t.after(() => new Promise((r) => server.close(r)));
  });
}

// a clone with one commit on main, origin = ORIGIN; pushes go to the refusing server; SSH reaches a bare
// repository when `sshWorks`, else nothing
async function clone(t, { sshWorks }) {
  quietGitEnv(t);
  const server = await refusingServer(t);
  const tmp = scratch(t, 'canonical');
  const work = path.join(tmp, 'work');
  fs.mkdirSync(work);
  git(work, 'init', '-q');
  commit(work, 'a.txt', 'a\n', 'init');
  git(work, 'remote', 'add', 'origin', ORIGIN);
  git(work, 'config', `url.${server}/acme/widgets.git.pushInsteadOf`, ORIGIN);
  const sshTarget = sshWorks ? path.join(tmp, 'remote.git') : path.join(tmp, 'missing.git');
  if (sshWorks) git(tmp, 'init', '-q', '--bare', sshTarget);
  git(work, 'config', `url.${sshTarget.replace(/\\/g, '/')}.insteadOf`, SSH);
  return work;
}

function fakeRun(workDir, mode) {
  const events = [];
  return {
    wf: { orchestrator: { worktree: { repo: workDir, base: 'main', remote: "{{ inputs.mode != 'local' }}", fork: "{{ inputs.mode == 'fork' }}" } } },
    ctx: { inputs: { mode } },
    worktree: { workDir },
    machine: { simulated: false },
    emitEvent: (type, data) => events.push({ type, data }),
    events,
  };
}

async function preflightError(run) {
  let message = '';
  await checkout().methods.checkPush.call(run).catch((e) => { message = String(e?.message || e); });
  return message;
}

test('#198 a Remote run whose HTTPS origin cannot push while SSH can: the preflight error names Switch to SSH', async (t) => {
  const message = await preflightError(fakeRun(await clone(t, { sshWorks: true }), 'remote'));
  assert.match(message, /Switch to SSH/);
});

test('#198 a Remote run whose HTTPS origin cannot push while SSH can: the preflight error names the SSH URL', async (t) => {
  const message = await preflightError(fakeRun(await clone(t, { sshWorks: true }), 'remote'));
  assert.equal(message.includes(SSH), true, message);
});

test('#198 guard: SSH cannot reach the repository either: the run still fails, without Switch to SSH', async (t) => {
  const message = await preflightError(fakeRun(await clone(t, { sshWorks: false }), 'remote'));
  assert.match(message, /cannot push its branch/);
  assert.doesNotMatch(message, /Switch to SSH/);
});
