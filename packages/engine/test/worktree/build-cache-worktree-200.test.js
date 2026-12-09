// #200 GUARD: removing a run's worktree (cleanupWorktrees, packages/engine/engine/worktree.js) keeps the
// shared Rust build cache (<workspace>/cache/cargo/<project>/<toolchain>, packages/engine/engine/build-cache.js),
// even when the worktree holds a `target` link to that cache dir: the link goes, its target stays.
// Throwaway repositories from test/worktree-helpers.js (no network).
//
// Contract (build-cache.js): buildCacheEnv gives CARGO_TARGET_DIR = <workspace>/cache/cargo/<project>/<toolchain>,
// outside every worktree; worktree removal never deletes it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { prepareWorktree, cleanupWorktrees } = require('../../engine/worktree');
const { commit, endedRun, fixture } = require('../worktree-helpers');

test('#200 cleanupWorktrees: an ended Rust run\'s worktree goes, the shared cargo cache it linked to stays', async (t) => {
  const f = fixture(t, 'canonical');
  commit(f.repo, 'Cargo.toml', '[package]\nname = "svc"\nversion = "0.1.0"\n');
  commit(f.repo, '.gitignore', 'target\n');
  const runsDir = path.join(f.tmp, 'runs');
  const name = '20261201-141810-rust0001';
  const wt = path.join(f.worktrees, name);
  await prepareWorktree({ repo: f.repo, base: 'main', dir: wt });
  endedRun(runsDir, name, { summary: { status: 'success' } });

  const tcDir = path.join(f.tmp, 'ws', 'cache', 'cargo', 'p', '1.83.0-x86_64-unknown-linux-gnu');
  fs.mkdirSync(path.join(tcDir, 'debug'), { recursive: true });
  const rlib = path.join(tcDir, 'debug', 'lib.rlib');
  fs.writeFileSync(rlib, 'rlib');
  fs.symlinkSync(tcDir, path.join(wt, 'target'), process.platform === 'win32' ? 'junction' : 'dir');

  const removed = await cleanupWorktrees({ worktreesDir: f.worktrees, runsDir, active: [] });
  assert.equal(removed.length, 1);
  assert.equal(fs.existsSync(wt), false);
  assert.equal(fs.existsSync(rlib), true);
});
