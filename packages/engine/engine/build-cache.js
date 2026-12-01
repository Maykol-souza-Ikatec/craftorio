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
// never deletes it and no worktree gets its own `target/`. The dir is touched at each use so the size
// cap evicts the toolchain dirs used least recently. sccache, when installed, is the RUSTC_WRAPPER too
// (its own cache is shared across projects). Projects without Cargo.toml get no variable; rustc
// missing → no variable either.
//
// One slot per concurrent checkout (`claimTargetSlot`): <toolchain>/slot-<n>, held by a lock file
// (machine-slot's tryTake: <toolchain>/slot-<n>.slot, never expiring while its process lives) while a
// run's worktree, base or last-green checkout uses it. Cargo decides a workspace crate is fresh from
// its sources' mtime against the last build, with paths relative to the workspace, so two checkouts of
// the same project in one target dir would run each other's test binaries (rust-lang/cargo#6529). A
// slot records the checkout it last built; claimed by another one, the checkout's path crates (its
// members and the path dependencies, `workspaceCrates`) are cleaned there first (`cargo clean -p …`),
// the compiled registry dependencies stay; when they cannot be named or cleaned, the slot is emptied.
// A toolchain lock (<project>/<toolchain>.slot) is held while a slot is picked and while the cleanup
// removes the whole toolchain dir, so no run takes a slot in a folder being deleted.
// Settings › General shows the size and clears it (buildCache:info / buildCache:clear); the cleanup of
// ended runs prunes it to MAX_BYTES, oldest first: a toolchain dir none of whose slots is held goes
// whole, in a toolchain dir in use only its free slots go. A slot in use is never removed, so the cache
// can pass the cap while runs hold more than that.
const fs = require('fs');
const path = require('path');
const {
  dirBytes,
  linkTarget,
  projectSlug,
  runCommand,
} = require('./deps-cache');
const {
  acquireSlot,
  slotHolder,
  tryTake,
} = require('./machine-slot');
const { samePath } = require('../domains/machine/platform-paths');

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

const MAX_SLOTS = 64;
const SLOT_MARK = '.craftorio-checkout';
// The cache's locks are machine-slot files held as long as their process lives (never by age, never
// inherited): { name, dir } → <dir>/<name>.slot
const LOCK_OPTS = { maxHoldMs: Infinity, inherit: '' };
const slotLock = (/** @type {string} */ targetDir, /** @type {number} */ n) => ({ name: `slot-${n}`, dir: targetDir });
const toolchainLock = (/** @type {string} */ targetDir) => ({ name: path.basename(targetDir), dir: path.dirname(targetDir) });
// taken now → release(), or null when another process holds it (or it cannot be written)
function tryLock(/** @type {{ name: string, dir: string }} */ lock) {
  try { return tryTake(lock.name, { dir: lock.dir, ...LOCK_OPTS }).release || null; } catch { return null; }
}
const lockInUse = (/** @type {{ name: string, dir: string }} */ lock) => !!slotHolder(lock.name, { dir: lock.dir, maxHoldMs: Infinity });
// the cleanup may hold the toolchain lock while it deletes gigabytes: a claim waits that long
const TOOLCHAIN_WAIT_MS = 10 * 60e3;

// Everything in a slot removed but the slot itself and its checkout mark (the next build there starts
// cold). The mark stays until the caller rewrites it after a full emptying: an emptying that fails
// halfway leaves the previous checkout's mark, so the next claim cleans the slot again.
function emptySlot(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (name !== SLOT_MARK) fs.rmSync(path.join(dir, name), { recursive: true, force: true, maxRetries: 3 });
  }
}

// The checkout's path crates cleaned out of a slot another checkout built (the registry dependencies
// stay); the slot is emptied when they cannot be named or cleaned. `workspaceCrates(checkout, env)`
// names them (the caller passes cargo-affected's pathCrates: requiring it here would close a require
// cycle through suite-step and worktree).
async function cleanWorkspaceCrates({ dir, checkout, env, run, log, workspaceCrates }) {
  const cargoEnv = { ...env, CARGO_TARGET_DIR: dir };
  let names = [];
  try { names = [...new Set(await workspaceCrates(checkout, cargoEnv))].sort(); } catch { /* emptied below */ }
  const r = names.length
    ? await Promise.resolve().then(() => run('cargo', ['clean', ...names.flatMap((n) => ['-p', n])], { cwd: checkout, env: cargoEnv, timeoutMs: PROBE_TIMEOUT_MS * 5 })).catch(() => null)
    : null;
  if (r?.code === 0) {
    log('info', `build cache: ${path.basename(dir)} last built another checkout: cleaned its path crates (${names.join(', ')})`);
    return;
  }
  emptySlot(dir);
  log('info', `build cache: ${path.basename(dir)} last built another checkout and ${names.length ? `\`cargo clean -p\` failed (${names.join(', ')})` : 'its crates could not be named'}: emptied`);
}

/**
 * A slot of the shared target for one checkout: { dir, release } (null when every slot is taken, the
 * cleanup holds the toolchain dir too long or the cache cannot be written). The first free slot-<n>
 * is locked until release(); its previous checkout's path crates (named by `workspaceCrates`) are
 * cleaned when it was another one, the slot emptied when that fails. Never throws.
 * @param {{ targetDir: string, checkout: string, env?: Record<string, string | undefined>, run?: Function, log?: (level: string, message: string) => void, workspaceCrates?: (checkout: string, env: Record<string, string | undefined>) => Promise<string[]>, waitMs?: number }} opts
 * @returns {Promise<{ dir: string, release: () => void } | null>}
 */
async function claimTargetSlot({ targetDir, checkout, env = {}, run = runCommand, log = () => {}, workspaceCrates = async () => [], waitMs = TOOLCHAIN_WAIT_MS }) {
  let release = null;
  let n = 0;
  try {
    const tl = toolchainLock(targetDir);
    const held = await acquireSlot(tl.name, { dir: tl.dir, waitMs, pollMs: 500, ...LOCK_OPTS });
    try {
      for (; n < MAX_SLOTS && !release; n++) release = tryLock(slotLock(targetDir, n));
    } finally {
      held.release();
    }
  } catch {
    return null;
  }
  if (!release) return null;
  const dir = path.join(targetDir, `slot-${n - 1}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const mark = path.join(dir, SLOT_MARK);
    let prev = '';
    try { prev = fs.readFileSync(mark, 'utf8').trim(); } catch { /* a new slot */ }
    if (prev && !samePath(prev, checkout)) await cleanWorkspaceCrates({ dir, checkout, env, run, log, workspaceCrates });
    fs.writeFileSync(mark, path.resolve(checkout));
    const now = new Date();
    try { fs.utimesSync(dir, now, now); } catch { /* still usable */ }
    return { dir, release };
  } catch {
    release();
    return null;
  }
}

// The slots of a toolchain dir: { n, dir, lock, held }
function listSlots(toolchainDir) {
  let names = [];
  try { names = fs.readdirSync(toolchainDir); } catch { return []; }
  const ns = [...new Set(names.map((f) => /^slot-(\d+)(\.slot)?$/.exec(f)).filter(Boolean).map((m) => Number(/** @type {RegExpExecArray} */ (m)[1])))];
  return ns.map((n) => {
    const lock = slotLock(toolchainDir, n);
    return { n, dir: path.join(toolchainDir, `slot-${n}`), lock, held: lockInUse(lock) };
  });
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

// What the cleanup may remove, oldest first: a toolchain dir with no slot in use, whole (under its
// toolchain lock); in one in use, each free slot (under its slot lock).
// → { units: [{ dir, label, mtime, bytes, lock, whole }], total, inUse }
function pruneUnits(cacheDir) {
  const units = [];
  let total = 0;
  let inUse = 0;
  const mtimeOf = (/** @type {string} */ d) => { try { return fs.statSync(d).mtimeMs; } catch { return 0; } };
  for (const t of listToolchainDirs(cacheDir)) {
    const bytes = dirBytes(t.dir);
    total += bytes;
    const slots = listSlots(t.dir);
    const label = `${t.project}/${t.toolchain}`;
    if (!slots.some((s) => s.held)) {
      units.push({ dir: t.dir, label, mtime: t.mtime, bytes, lock: toolchainLock(t.dir), whole: true });
      continue;
    }
    inUse += 1;
    for (const s of slots) {
      if (!s.held && fs.existsSync(s.dir)) units.push({ dir: s.dir, label: `${label}/slot-${s.n}`, mtime: mtimeOf(s.dir), bytes: dirBytes(s.dir), lock: s.lock, whole: false });
    }
  }
  return { units: units.sort((a, b) => a.mtime - b.mtime), total, inUse };
}

/**
 * Removes the least recently used toolchain dirs (or free slots of one in use) until the cache fits
 * maxBytes (0: Settings › Clear). A slot a checkout holds is never removed (kept: the toolchain dirs
 * in use); a folder still locked by a program (EBUSY) stays for the next time.
 * @param {{ cacheDir: string, maxBytes?: number, now?: number, log?: (level: string, message: string) => void }} opts
 * @returns {{ removed: string[], freedBytes: number, kept: number }}
 */
function pruneBuildCache({ cacheDir, maxBytes = MAX_BYTES, now = Date.now(), log = () => {} }) {
  const { units, total: all, inUse } = pruneUnits(cacheDir);
  const removed = [];
  let freed = 0;
  let total = all;
  for (const u of units) {
    if (maxBytes > 0 && total <= maxBytes) break;
    // locked while it goes, so no run claims a slot there meanwhile; a toolchain dir is checked again
    // under its lock (a run may have claimed a slot since the listing)
    const release = tryLock(u.lock);
    if (!release) continue;
    try {
      if (!u.whole || !listSlots(u.dir).some((s) => s.held)) fs.rmSync(u.dir, { recursive: true, force: true, maxRetries: 3 });
    } catch { /* in use */ }
    release();
    if (fs.existsSync(u.dir)) continue;
    removed.push(u.dir);
    freed += u.bytes;
    total -= u.bytes;
    const days = Math.round((now - u.mtime) / 864e5);
    log('info', `build cache: removed ${u.label} (${maxBytes ? `over the size cap, last used ${days} day(s) ago` : 'cleared'})`);
  }
  return { removed, freedBytes: freed, kept: inUse };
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
  claimTargetSlot,
  MAX_BYTES,
  pruneBuildCache,
  toolchainKey,
  unlinkBuildTarget,
};
