// @ts-check
// Affected crates first for a Cargo workspace (#200): the suite's `scope: affected` round runs
// `cargo test -p <crate> …` for the crates the change touches and their dependents in the workspace
// (from `cargo metadata --format-version 1 --no-deps`), fails fast there, and runs the whole workspace
// after, as before. Cargo.lock or the root Cargo.toml changed: every crate may change, so no selection
// (null). Only files outside any crate changed: nothing selected ([]), the whole run decides.
const path = require('path');
const { execFile } = require('child_process');
const {
  cargoTestWith,
  isPlainCargoTest,
} = require('./suite-step');

const slash = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '');

/**
 * @param {{ metadata: any, changedFiles: string[] }} input
 * @returns {string[] | null} sorted package names, null for the whole workspace
 */
function affectedCrates({ metadata, changedFiles }) {
  if (!metadata?.workspace_root || !Array.isArray(metadata.packages)) return null;
  const files = (changedFiles || []).map(slash);
  if (files.some((f) => f === 'Cargo.lock' || f === 'Cargo.toml')) return null;
  const root = metadata.workspace_root;
  const memberIds = new Set(metadata.workspace_members || metadata.packages.map((p) => p.id));
  const members = metadata.packages.filter((p) => memberIds.has(p.id)).map((p) => {
    const abs = path.dirname(p.manifest_path);
    return { name: p.name, abs: slash(path.resolve(abs)), dir: slash(path.relative(root, abs)), deps: p.dependencies || [] };
  });
  // the crate a file belongs to: the deepest crate folder holding it (`core` never holds `core-macros/…`)
  const owner = (f) => members
    .filter((m) => m.dir === '' || f === m.dir || f.startsWith(`${m.dir}/`))
    .sort((a, b) => b.dir.length - a.dir.length)[0];
  // reverse graph: crate → the workspace crates that depend on it through a path dependency
  const byAbs = new Map(members.map((m) => [m.abs, m.name]));
  const dependents = new Map();
  for (const m of members) {
    for (const d of m.deps) {
      const dep = d.path ? byAbs.get(slash(path.resolve(d.path))) : null;
      if (!dep || dep === m.name) continue;
      if (!dependents.has(dep)) dependents.set(dep, new Set());
      dependents.get(dep).add(m.name);
    }
  }
  const picked = new Set();
  const queue = files.map(owner).filter(Boolean).map((m) => m.name);
  while (queue.length) {
    const name = queue.shift();
    if (picked.has(name)) continue;
    picked.add(name);
    for (const d of dependents.get(name) || []) queue.push(d);
  }
  return [...picked].sort();
}

// 'cargo test --locked' + ['api'] → 'cargo test -p api --locked'; null when there is nothing to narrow:
// no crate, not a plain `cargo test`, or a command already narrowed to packages (-p/--package). Cargo
// ignores -p next to --workspace/--all, so those go; an --exclude'd crate stays out (and goes too).
const WHOLE_WORKSPACE = /\s(?:--workspace|--all)(?=\s|$)/g;
const EXCLUDE = /\s--exclude(?:=|\s+)(\S+)/g;
function affectedCargoCommand(command, crates) {
  const cmd = String(command || '');
  if (!crates?.length || !isPlainCargoTest(cmd) || /\s(?:-p|--package)(?:=|\s|$)/.test(cmd)) return null;
  const excluded = new Set([...cmd.matchAll(EXCLUDE)].map((m) => m[1]));
  const picked = crates.filter((c) => !excluded.has(c));
  if (!picked.length) return null;
  return cargoTestWith(cmd.replace(EXCLUDE, '').replace(WHOLE_WORKSPACE, ''), picked.map((c) => `-p ${c}`).join(' '));
}

// The whole stdout of a command (deps-cache's runCommand keeps only its tail): { code, output }
/**
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ cwd?: string, env?: Record<string, string>, timeoutMs?: number }} [opts]
 * @returns {Promise<{ code: number | null, output: string }>}
 */
function runFull(cmd, args, { cwd, env, timeoutMs = 120e3 } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, env: env ? { ...process.env, ...env } : undefined, timeout: timeoutMs, maxBuffer: 64 * 1024 ** 2, windowsHide: true }, (err, stdout) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : null) : 0, output: String(stdout || '') });
    });
  });
}

// `cargo metadata` of the workspace at `dir`, parsed; null when cargo fails (never throws)
/**
 * @param {string} dir
 * @param {{ env?: Record<string, string>, run?: typeof runFull, deps?: boolean }} [opts]
 */
async function cargoMetadata(dir, { env, run = runFull, deps = false } = {}) {
  // deps: the whole resolved graph, from Cargo.lock and the local registry only (never writes a lock)
  const r = await run('cargo', ['metadata', '--format-version', '1', ...(deps ? ['--frozen'] : ['--no-deps'])], { cwd: dir, env });
  if (r?.code !== 0) return null;
  try { return JSON.parse(String(r.output).slice(String(r.output).indexOf('{'))); } catch { return null; }
}

/**
 * The crates built from the checkout's own sources (#200, build-cache.js cleans them out of a shared
 * target slot): every package without a registry `source` in the resolved graph (members, path
 * dependencies, `[patch]` paths); without a usable Cargo.lock, the members and their direct path
 * dependencies. [] when cargo answers neither (the caller empties the slot).
 * @param {string} dir
 * @param {{ env?: Record<string, string>, run?: typeof runFull }} [opts]
 * @returns {Promise<string[]>}
 */
async function pathCrates(dir, { env, run = runFull } = {}) {
  const all = await cargoMetadata(dir, { env, run, deps: true });
  if (Array.isArray(all?.packages)) return all.packages.filter((p) => p.source == null).map((p) => p.name);
  const own = await cargoMetadata(dir, { env, run });
  return (own?.packages || []).flatMap((p) => [p.name, ...(p.dependencies || []).filter((d) => d.path).map((d) => d.name)]);
}

module.exports = {
  affectedCargoCommand,
  affectedCrates,
  cargoMetadata,
  pathCrates,
};
