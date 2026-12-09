// packages/engine/engine/cargo-affected.js (#200): the suite runs the affected crates of a Cargo workspace
// first (the crates the change touches and their dependents, from `cargo metadata`), then the whole suite.
// Acceptance tests written before the code.
//
// Contract:
// - affectedCrates({ metadata, changedFiles }): metadata = parsed JSON of
//   `cargo metadata --format-version 1 --no-deps` (workspace_root, workspace_members (ids),
//   packages: [{ id, name, manifest_path, dependencies: [{ name, path? }] }], workspace path deps carry
//   `path`); changedFiles = paths relative to workspace_root, forward slashes (git diff --name-only).
//   → sorted package names: crates whose folder holds a changed file + their transitive dependents in the
//   workspace; null when Cargo.lock or the root Cargo.toml changed (whole workspace); [] when only files
//   outside any crate changed.
// - affectedCargoCommand(command, crates): 'cargo test' + ['api','core'] → 'cargo test -p api -p core'
//   (the command's own flags kept); crates null or [] → null; a non-cargo command → null.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');

const load = () => require('../../engine/cargo-affected');

// A fake absolute workspace root (never read from disk): the metadata only carries paths.
const root = path.join(os.tmpdir(), 'cargo-ws-200');

function crate(name, deps = []) {
  const dir = path.join(root, 'crates', name);
  const id = `path+file://${dir.replace(/\\/g, '/')}#${name}@0.1.0`;
  return {
    id,
    name,
    manifest_path: path.join(dir, 'Cargo.toml'),
    dependencies: [
      ...deps.map((d) => ({ name: d, path: path.join(root, 'crates', d) })),
      { name: 'serde' }, // a registry dependency: no path, outside the workspace
    ],
  };
}

// core <- store <- api <- cli; tools independent; core-macros independent (a name that starts like core)
function metadata() {
  const packages = [
    crate('core'),
    crate('store', ['core']),
    crate('api', ['store']),
    crate('cli', ['api']),
    crate('tools'),
    crate('core-macros'),
  ];
  return { workspace_root: root, workspace_members: packages.map((p) => p.id), packages, target_directory: path.join(root, 'target'), version: 1 };
}

const affected = (changedFiles) => load().affectedCrates({ metadata: metadata(), changedFiles });

test('#200 affectedCrates: a change in core selects core and every crate that depends on it, transitively', () => {
  assert.deepEqual(affected(['crates/core/src/lib.rs']), ['api', 'cli', 'core', 'store']);
});

test('#200 affectedCrates: a change in an independent crate selects only it', () => {
  assert.deepEqual(affected(['crates/tools/src/main.rs']), ['tools']);
});

test('#200 affectedCrates: changes in api and tools select api, its dependent cli, and tools', () => {
  assert.deepEqual(affected(['crates/api/src/routes.rs', 'crates/tools/Cargo.toml']), ['api', 'cli', 'tools']);
});

test('#200 affectedCrates: a change in crates/core-macros does not select core (folder prefix trap)', () => {
  assert.deepEqual(affected(['crates/core-macros/src/lib.rs']), ['core-macros']);
});

test('#200 affectedCrates: Cargo.lock or the root Cargo.toml changed means the whole workspace (null)', () => {
  assert.equal(affected(['Cargo.lock']), null);
  assert.equal(affected(['Cargo.toml', 'crates/tools/src/main.rs']), null);
});

test('#200 affectedCrates: only files outside any crate changed selects nothing', () => {
  const r = affected(['README.md']);
  assert.ok(Array.isArray(r));
  assert.equal(r.length, 0);
});

test('#200 affectedCargoCommand: cargo test gets one -p per crate', () => {
  const cmd = load().affectedCargoCommand('cargo test', ['api', 'core']);
  assert.equal(typeof cmd, 'string');
  assert.ok(cmd.startsWith('cargo test'), cmd);
  assert.match(cmd, /(^|\s)-p api(\s|$)/);
  assert.match(cmd, /(^|\s)-p core(\s|$)/);
});

test('#200 affectedCargoCommand: the command\'s own flags are kept', () => {
  const cmd = load().affectedCargoCommand('cargo test --locked', ['api']);
  assert.equal(typeof cmd, 'string');
  assert.ok(cmd.startsWith('cargo test'), cmd);
  assert.match(cmd, /--locked/);
  assert.match(cmd, /(^|\s)-p api(\s|$)/);
});

test('#200 affectedCargoCommand: no crates (null or []) or a non-cargo command gives null', () => {
  const { affectedCargoCommand } = load();
  assert.equal(affectedCargoCommand('cargo test', null), null);
  assert.equal(affectedCargoCommand('cargo test', []), null);
  assert.equal(affectedCargoCommand('npm test', ['api']), null);
});
