// packages/engine/engine/check-step.js (#200): a found check that fails in the run runs again on the
// base with the base checkout's own Cargo target slot (the base's `env`), never the run's
// CARGO_TARGET_DIR; a base without a slot gets none. The child process is a fake `run` that records
// the env of each call (the cargo stubs on PATH are never run).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runCheck } = require('../../engine/check-step');

function tmp(t, files = {}) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'check-base-slot-200-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text, { mode: 0o755 });
  }
  return dir;
}
// a PATH where only cargo and clippy are installed (stub files, never run)
function installed(t) {
  const bin = tmp(t, Object.fromEntries(['cargo', 'cargo-clippy'].flatMap((n) => [[n, '#!/bin/sh\nexit 0\n'], [`${n}.cmd`, '']])));
  return { PATH: bin, PATHEXT: '.CMD' };
}
const RUST = { 'Cargo.toml': '[package]\nname = "lib"\nversion = "0.1.0"\nedition = "2021"\n', 'src/lib.rs': 'pub fn f() {}\n' };

// clippy fails in the run with a new finding; on the base with an old one → { calls: [{ onBase, env }] }
async function failingClippy(t, baseEnv) {
  const env = { ...installed(t), CARGO_TARGET_DIR: '/cache/cargo/proj/tc/slot-0' };
  const dir = tmp(t, { ...RUST, 'src/new.rs': 'fn g() { let x = 1; }\n' });
  const baseDir = tmp(t, RUST);
  const calls = [];
  const run = async ({ cwd, env: childEnv, logFile }) => {
    const onBase = cwd === baseDir;
    calls.push({ onBase, target: childEnv.CARGO_TARGET_DIR, hasTarget: 'CARGO_TARGET_DIR' in childEnv, path: childEnv.PATH });
    fs.writeFileSync(logFile, onBase ? 'src/lib.rs:1:1: warning: old\n' : 'src/lib.rs:1:1: warning: old\nsrc/new.rs:3:9: warning: unused variable: `x`\n');
    return { code: 101, timedOut: false, error: null };
  };
  const out = await runCheck({ dir, command: '', logFile: path.join(tmp(t), 'check-1.log'), env, run, baseCheckout: async () => ({ dir: baseDir, ...(baseEnv ? { env: baseEnv } : {}) }) });
  return { out, calls, env };
}

test('#200 check on the base: the base\'s slot replaces the run\'s CARGO_TARGET_DIR', async (t) => {
  const { out, calls, env } = await failingClippy(t, { CARGO_TARGET_DIR: '/cache/cargo/proj/tc/slot-1' });
  const run = calls.filter((c) => !c.onBase);
  const base = calls.filter((c) => c.onBase);
  assert.equal(base.length >= 1, true, 'the check ran again on the base');
  assert.deepEqual(run.map((c) => c.target), ['/cache/cargo/proj/tc/slot-0']);
  assert.deepEqual(base.map((c) => c.target), ['/cache/cargo/proj/tc/slot-1']);
  assert.equal(base[0].path, env.PATH, 'the other variables stay');
  assert.equal(out.status, 'fail', out.message);
});

test('#200 check on the base: a base without a slot gets no CARGO_TARGET_DIR, never the run\'s', async (t) => {
  const { calls } = await failingClippy(t, null);
  const base = calls.filter((c) => c.onBase);
  assert.equal(base.length >= 1, true, 'the check ran again on the base');
  assert.deepEqual(base.map((c) => c.hasTarget), [false]);
  assert.deepEqual(calls.filter((c) => !c.onBase).map((c) => c.target), ['/cache/cargo/proj/tc/slot-0']);
});
