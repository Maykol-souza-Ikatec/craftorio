// @ts-check
// Compiled builds shared per project and toolchain (#200). Every Rust run used to compile its whole
// Cargo workspace from scratch in its own worktree's `target/` (14 GB and 40 minutes on a several-crate
// workspace), although the crates registry (~/.cargo/registry) was already shared. Now the engine gives
// each run of a Cargo project one target dir shared by every worktree of that project:
//
//   <workspace>/cache/cargo/<project>/<toolchain>   CARGO_TARGET_DIR of every run of <project>
//
// toolchain = `<release>-<host>` from `rustc -vV` (another rustc or host gets its own dir, so a
// toolchain upgrade never mixes artifacts). The dir is outside the worktree, so a worktree's removal
// never deletes it and no worktree gets its own `target/`. Concurrent runs: Cargo locks the target dir
// itself (a second `cargo build` waits with "Blocking waiting for file lock on build directory"), so
// two runs never write it at once; the dir is touched at each use so the size cap evicts the toolchain
// dirs used least recently. sccache, when installed, is the RUSTC_WRAPPER too (its own cache is shared
// across projects). Projects without Cargo.toml get no variable; rustc missing → no variable either.
// Settings › General shows the size and clears it (buildCache:info / buildCache:clear); the cleanup
// of ended runs prunes it to MAX_BYTES, oldest toolchain dirs first.
const fs = require('fs');
const path = require('path');
const {
  dirBytes,
  linkTarget,
  projectSlug,
  runCommand,
} = require('./deps-cache');

const MAX_BYTES = 30 * 1024 ** 3;
const PROBE_TIMEOUT_MS = 60e3;

// `rustc -vV` → '<release>-<host>' (filesystem-safe), null without both lines
function toolchainKey(text) {
  const field = (name) => (String(text || '').match(new RegExp(`^${name}:\\s*(\\S+)\\s*$`, 'm')) || [])[1];
  const release = field('release');
  const host = field('host');
  if (!release || !host) return null;
  return `${release}-${host}`.replace(/[^A-Za-z0-9._-]+/g, '-');
}

/**
 * The variables a run of a Cargo project gets: { CARGO_TARGET_DIR, RUSTC_WRAPPER? }; {} for any other
 * project or when rustc does not answer. Never throws.
 */
async function buildCacheEnv({ workDir, cacheDir, project, run = runCommand }) {
  if (!workDir || !fs.existsSync(path.join(workDir, 'Cargo.toml'))) return {};
  try {
    const rustc = await run('rustc', ['-vV'], { cwd: workDir, timeoutMs: PROBE_TIMEOUT_MS });
    const key = rustc?.code === 0 ? toolchainKey(rustc.output) : null;
    if (!key) return {};
    const dir = path.join(cacheDir, projectSlug(project), key);
    fs.mkdirSync(dir, { recursive: true });
    const now = new Date();
    try { fs.utimesSync(dir, now, now); } catch { /* touched by another run */ }
    const env = { CARGO_TARGET_DIR: dir };
    const sccache = await run('sccache', ['--version'], { cwd: workDir, timeoutMs: PROBE_TIMEOUT_MS });
    if (sccache?.code === 0) env.RUSTC_WRAPPER = 'sccache';
    return env;
  } catch {
    return {};
  }
}

// Every toolchain dir of the cache: { dir, project, toolchain, mtime }
function listToolchainDirs(cacheDir) {
  const out = [];
  let projects = [];
  try { projects = fs.readdirSync(cacheDir, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { return []; }
  for (const p of projects) {
    let list = [];
    try { list = fs.readdirSync(path.join(cacheDir, p.name), { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      if (!e.isDirectory()) continue;
      const dir = path.join(cacheDir, p.name, e.name);
      let mtime = 0;
      try { mtime = fs.statSync(dir).mtimeMs; } catch { /* gone */ }
      out.push({ dir, project: p.name, toolchain: e.name, mtime });
    }
  }
  return out;
}

/** Size of the cache for Settings: { dir, entries, bytes } */
function buildCacheInfo(cacheDir) {
  const list = listToolchainDirs(cacheDir);
  return { dir: cacheDir, entries: list.length, bytes: list.reduce((a, e) => a + dirBytes(e.dir), 0) };
}

/**
 * Removes the least recently used toolchain dirs until the cache fits maxBytes (0: Settings › Clear).
 * keepRecentMs: the automatic cleanup keeps the dirs a run used that recently (it may be building in
 * them). A folder still locked by a program (EBUSY) stays for the next time.
 * @returns {{ removed: string[], freedBytes: number }}
 */
/** @param {{ cacheDir: string, maxBytes?: number, now?: number, keepRecentMs?: number, log?: (level: string, message: string) => void }} opts */
function pruneBuildCache({ cacheDir, maxBytes = MAX_BYTES, now = Date.now(), keepRecentMs = 0, log = () => {} }) {
  const list = listToolchainDirs(cacheDir).map((e) => ({ ...e, bytes: dirBytes(e.dir) }));
  const removed = [];
  let freed = 0;
  let total = list.reduce((a, e) => a + e.bytes, 0);
  for (const e of list.sort((a, b) => a.mtime - b.mtime)) {
    if (maxBytes > 0 && total <= maxBytes) break;
    if (keepRecentMs && now - e.mtime < keepRecentMs) continue;
    try { fs.rmSync(e.dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* in use */ }
    if (fs.existsSync(e.dir)) continue;
    removed.push(e.dir);
    freed += e.bytes;
    total -= e.bytes;
    const days = Math.round((now - e.mtime) / 864e5);
    log('info', `build cache: removed ${e.project}/${e.toolchain} (${maxBytes ? `over the size cap, last used ${days} day(s) ago` : 'cleared'})`);
  }
  return { removed, freedBytes: freed };
}

// A worktree's `target` link into the cache is unlinked (never followed) before the worktree is deleted
function unlinkBuildTarget(dir) {
  const target = path.join(dir, 'target');
  if (!linkTarget(target)) return false;
  try { fs.unlinkSync(target); return true; } catch { return false; }
}

module.exports = {
  buildCacheEnv,
  buildCacheInfo,
  MAX_BYTES,
  pruneBuildCache,
  toolchainKey,
  unlinkBuildTarget,
};
