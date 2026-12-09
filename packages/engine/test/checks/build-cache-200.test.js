// packages/engine/engine/build-cache.js (#200): Rust builds share one CARGO_TARGET_DIR per project and
// toolchain under <workspace>/cache/cargo/<project>/<toolchain>, with sccache as RUSTC_WRAPPER when
// installed, and a size cap evicting the oldest toolchain dirs. Acceptance tests written before the code.
//
// Contract:
// - MAX_BYTES === 30 * 1024 ** 3 (default cap)
// - toolchainKey(rustcVV): the text of `rustc -vV` → a filesystem-safe string (/^[A-Za-z0-9._-]+$/)
//   containing the release and the host; same text → same key; another release or host → another key;
//   a text without release/host ('' or an error) → null. \r\n line endings are accepted.
// - async buildCacheEnv({ workDir, cacheDir, project, run }) → env vars to add to a run:
//   no Cargo.toml in workDir → {} (and rustc is never run); rustc answers → { CARGO_TARGET_DIR } inside
//   cacheDir (<cacheDir>/<project>/<toolchainKey>), not inside workDir, created on disk; same project and
//   toolchain from another worktree → same dir; another project or release → another dir;
//   `sccache --version` code 0 → RUSTC_WRAPPER too (basename 'sccache'); sccache missing → no key;
//   rustc missing → {} (never throws). `run(cmd, args, opts)` → Promise<{ code, output }>, a missing
//   command → { code: null, output: '<cmd> not found in PATH' }.
// - buildCacheInfo(cacheDir) → { dir, entries (toolchain dirs across projects), bytes (sum of file sizes) }
// - pruneBuildCache({ cacheDir, maxBytes = MAX_BYTES, now }) → { removed: string[] (toolchain dirs),
//   freedBytes }: oldest (mtime) first until total ≤ maxBytes; maxBytes 0 clears everything.
// `run` is always a fake here: no real rustc or sccache is spawned.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const load = () => require('../../engine/build-cache');

function tmpDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

const rustcVV = ({ release = '1.83.0', host = 'x86_64-unknown-linux-gnu', eol = '\n' } = {}) => [
  `rustc ${release} (90b35a623 2024-11-26)`,
  'binary: rustc',
  'commit-hash: 90b35a6239c3d8bdabc530a6a0816f7ff89a0aaf',
  'commit-date: 2024-11-26',
  `host: ${host}`,
  `release: ${release}`,
  'LLVM version: 19.1.1',
  '',
].join(eol);

// A fake process boundary: answers rustc -vV with `rustc` (null: not installed) and sccache --version
// when `sccache`; records every call as "<cmd basename> <args>".
function fakeRun({ rustc = rustcVV(), sccache = false } = {}) {
  const calls = [];
  const run = async (cmd, args = [], opts = {}) => {
    const name = path.parse(String(cmd)).name;
    calls.push(name);
    if (name === 'rustc') return rustc == null ? { code: null, output: 'rustc not found in PATH' } : { code: 0, output: rustc };
    if (name === 'sccache') return sccache ? { code: 0, output: 'sccache 0.8.2\n' } : { code: null, output: 'sccache not found in PATH' };
    return { code: null, output: `${cmd} not found in PATH` };
  };
  return { run, calls };
}

function cargoProject(t, prefix = 'wt-') {
  const dir = tmpDir(t, prefix);
  fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname = "svc"\nversion = "0.1.0"\n');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'lib.rs'), '');
  return dir;
}

const inside = (parent, child) => {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};

// <cacheDir>/<project>/<tc>/debug/x.rlib of `bytes` bytes, the dir and its files dated `daysAgo` days back
function seed(cacheDir, project, tc, bytes, daysAgo = 0) {
  const dir = path.join(cacheDir, project, tc);
  fs.mkdirSync(path.join(dir, 'debug'), { recursive: true });
  const file = path.join(dir, 'debug', 'x.rlib');
  fs.writeFileSync(file, Buffer.alloc(bytes));
  const when = (Date.now() - daysAgo * 864e5) / 1000;
  for (const p of [file, path.join(dir, 'debug'), dir]) fs.utimesSync(p, when, when);
  return dir;
}

// ---- MAX_BYTES / toolchainKey ----------------------------------------------------------------------

test('#200 MAX_BYTES: the default cap is 30 GB', () => {
  assert.equal(load().MAX_BYTES, 30 * 1024 ** 3);
});

test('#200 toolchainKey: filesystem-safe, holds the release and host, stable for the same text', () => {
  const { toolchainKey } = load();
  const key = toolchainKey(rustcVV());
  assert.equal(typeof key, 'string');
  assert.match(key, /^[A-Za-z0-9._-]+$/);
  assert.ok(key.includes('1.83.0'), key);
  assert.ok(key.includes('x86_64-unknown-linux-gnu'), key);
  assert.equal(toolchainKey(rustcVV()), key);
});

test('#200 toolchainKey: another release or another host gives another key', () => {
  const { toolchainKey } = load();
  const key = toolchainKey(rustcVV());
  assert.notEqual(toolchainKey(rustcVV({ release: '1.84.0' })), key);
  assert.notEqual(toolchainKey(rustcVV({ host: 'aarch64-apple-darwin' })), key);
});

test('#200 toolchainKey: a Windows output (\\r\\n, msvc host) gives a safe key with that host', () => {
  const { toolchainKey } = load();
  const key = toolchainKey(rustcVV({ host: 'x86_64-pc-windows-msvc', eol: '\r\n' }));
  assert.equal(typeof key, 'string');
  assert.match(key, /^[A-Za-z0-9._-]+$/);
  assert.ok(key.includes('x86_64-pc-windows-msvc'), key);
  assert.ok(key.includes('1.83.0'), key);
});

test('#200 toolchainKey: a text without release or host is null', () => {
  const { toolchainKey } = load();
  assert.equal(toolchainKey(''), null);
  assert.equal(toolchainKey('error: no default toolchain configured'), null);
});

// ---- buildCacheEnv -----------------------------------------------------------------------------------

test('#200 buildCacheEnv: a project without Cargo.toml gets no variables and rustc is never run', async (t) => {
  const workDir = tmpDir(t, 'node-');
  fs.writeFileSync(path.join(workDir, 'package.json'), '{"name":"p"}');
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const { run, calls } = fakeRun({ sccache: true });
  const env = await load().buildCacheEnv({ workDir, cacheDir, project: 'p', run });
  assert.equal(Object.keys(env).length, 0);
  assert.equal(calls.includes('rustc'), false);
});

test('#200 buildCacheEnv: a Cargo project gets a CARGO_TARGET_DIR in the workspace cache, keyed by toolchain, outside the worktree', async (t) => {
  const { buildCacheEnv, toolchainKey } = load();
  const workDir = cargoProject(t);
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const env = await buildCacheEnv({ workDir, cacheDir, project: 'p', run: fakeRun().run });
  assert.equal(typeof env.CARGO_TARGET_DIR, 'string');
  assert.ok(inside(cacheDir, env.CARGO_TARGET_DIR), env.CARGO_TARGET_DIR);
  assert.ok(env.CARGO_TARGET_DIR.includes(toolchainKey(rustcVV())), env.CARGO_TARGET_DIR);
  assert.equal(inside(workDir, env.CARGO_TARGET_DIR), false);
});

test('#200 buildCacheEnv: two worktrees of the same project and toolchain share the dir; another project or release does not', async (t) => {
  const { buildCacheEnv } = load();
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const a = await buildCacheEnv({ workDir: cargoProject(t, 'wtA-'), cacheDir, project: 'p', run: fakeRun().run });
  const b = await buildCacheEnv({ workDir: cargoProject(t, 'wtB-'), cacheDir, project: 'p', run: fakeRun().run });
  const other = await buildCacheEnv({ workDir: cargoProject(t, 'wtC-'), cacheDir, project: 'q', run: fakeRun().run });
  const newer = await buildCacheEnv({ workDir: cargoProject(t, 'wtD-'), cacheDir, project: 'p', run: fakeRun({ rustc: rustcVV({ release: '1.84.0' }) }).run });
  assert.equal(typeof a.CARGO_TARGET_DIR, 'string');
  assert.equal(b.CARGO_TARGET_DIR, a.CARGO_TARGET_DIR);
  assert.notEqual(other.CARGO_TARGET_DIR, a.CARGO_TARGET_DIR);
  assert.notEqual(newer.CARGO_TARGET_DIR, a.CARGO_TARGET_DIR);
});

test('#200 buildCacheEnv: sccache installed adds RUSTC_WRAPPER=sccache; missing adds no RUSTC_WRAPPER', async (t) => {
  const { buildCacheEnv } = load();
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const withIt = await buildCacheEnv({ workDir: cargoProject(t), cacheDir, project: 'p', run: fakeRun({ sccache: true }).run });
  assert.equal(typeof withIt.RUSTC_WRAPPER, 'string');
  assert.equal(path.parse(withIt.RUSTC_WRAPPER).name, 'sccache');
  const without = await buildCacheEnv({ workDir: cargoProject(t), cacheDir, project: 'p', run: fakeRun({ sccache: false }).run });
  assert.equal(typeof without.CARGO_TARGET_DIR, 'string');
  assert.equal('RUSTC_WRAPPER' in without, false);
});

test('#200 buildCacheEnv: rustc missing gives {} without throwing', async (t) => {
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const env = await load().buildCacheEnv({ workDir: cargoProject(t), cacheDir, project: 'p', run: fakeRun({ rustc: null, sccache: true }).run });
  assert.equal(Object.keys(env).length, 0);
});

test('#200 buildCacheEnv: two concurrent calls for the same project and toolchain give the same dir, created on disk', async (t) => {
  const { buildCacheEnv } = load();
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const [a, b] = await Promise.all([
    buildCacheEnv({ workDir: cargoProject(t, 'wtA-'), cacheDir, project: 'p', run: fakeRun().run }),
    buildCacheEnv({ workDir: cargoProject(t, 'wtB-'), cacheDir, project: 'p', run: fakeRun().run }),
  ]);
  assert.equal(typeof a.CARGO_TARGET_DIR, 'string');
  assert.equal(b.CARGO_TARGET_DIR, a.CARGO_TARGET_DIR);
  assert.equal(fs.existsSync(a.CARGO_TARGET_DIR), true);
});

// ---- buildCacheInfo ----------------------------------------------------------------------------------

test('#200 buildCacheInfo: a missing cache dir is 0 entries, 0 bytes', (t) => {
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const info = load().buildCacheInfo(cacheDir);
  assert.equal(info.dir, cacheDir);
  assert.equal(info.entries, 0);
  assert.equal(info.bytes, 0);
});

test('#200 buildCacheInfo: counts the toolchain dirs across projects and sums their file sizes', (t) => {
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  seed(cacheDir, 'p', '1.83.0-x86_64-unknown-linux-gnu', 1000);
  seed(cacheDir, 'q', '1.83.0-x86_64-unknown-linux-gnu', 2500);
  const info = load().buildCacheInfo(cacheDir);
  assert.equal(info.dir, cacheDir);
  assert.equal(info.entries, 2);
  assert.equal(info.bytes, 3500);
});

// ---- pruneBuildCache ---------------------------------------------------------------------------------

test('#200 pruneBuildCache: over the cap, the oldest toolchain dir goes first, until the total fits', (t) => {
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const oldest = seed(cacheDir, 'p', 'tc-old', 1000, 3);
  const middle = seed(cacheDir, 'p', 'tc-mid', 1000, 2);
  const newest = seed(cacheDir, 'q', 'tc-new', 1000, 1);
  const r = load().pruneBuildCache({ cacheDir, maxBytes: 2000, now: Date.now() });
  assert.equal(r.removed.length, 1);
  assert.equal(path.basename(r.removed[0]), 'tc-old');
  assert.equal(r.freedBytes, 1000);
  assert.equal(fs.existsSync(oldest), false);
  assert.equal(fs.existsSync(middle), true);
  assert.equal(fs.existsSync(newest), true);
});

test('#200 pruneBuildCache: maxBytes 0 (Clear) removes every toolchain dir', (t) => {
  const { pruneBuildCache, buildCacheInfo } = load();
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  seed(cacheDir, 'p', 'tc-a', 1000, 3);
  seed(cacheDir, 'q', 'tc-b', 2500, 1);
  const r = pruneBuildCache({ cacheDir, maxBytes: 0, now: Date.now() });
  assert.equal(r.removed.length, 2);
  assert.equal(r.freedBytes, 3500);
  assert.equal(buildCacheInfo(cacheDir).entries, 0);
  assert.equal(buildCacheInfo(cacheDir).bytes, 0);
});

test('#200 pruneBuildCache: under the default cap nothing is removed', (t) => {
  const cacheDir = path.join(tmpDir(t, 'ws-'), 'cache', 'cargo');
  const a = seed(cacheDir, 'p', 'tc-a', 1000, 30);
  const r = load().pruneBuildCache({ cacheDir, now: Date.now() });
  assert.equal(r.removed.length, 0);
  assert.equal(r.freedBytes, 0);
  assert.equal(fs.existsSync(a), true);
});
