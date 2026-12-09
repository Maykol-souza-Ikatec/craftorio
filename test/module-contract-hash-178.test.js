// #178 (step 6 of #172, acceptance tests written before the code): a contract hash per engine module.
// Owner's decision (2026-11-29): the contract of a module is the JSDoc types of its entry file.
//
// Seams (scripts/contract.js, next to the channel contract's checkContract / currentContract):
// - moduleHash(entryFile): a hex hash of the entry's exported names and their types, resolved through
//   `typeof import('./file').fn` to the implementation's signature; the same for the same code anywhere;
// - moduleEntries(root?): { <module>: <entry path relative to the repository> };
// - moduleHashes(root?): { <module>: moduleHash(its entry) }, one per module of moduleEntries;
// - MODULES_FILE: the committed hashes, next to packages/contract/contract.json, JSON { modules: { <module>: <hash> } },
//   written by `npm run contract`;
// - checkModuleHashes(file = MODULES_FILE, hashes = moduleHashes()): null when the file holds these hashes,
//   else what to do (a message naming the stale module), as checkContract. `npm run check` (its `generated`
//   rule) reports it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const contract = () => require('../scripts/contract');

const FIRST_FIVE = ['platform', 'project', 'providers', 'run', 'workspace'];

const tmp = (t, prefix) => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

const IMPLEMENTATION = [
  '// @ts-check',
  '/**',
  ' * Reads a run.',
  ' * @param {string} id',
  ' * @returns {{ id: string, done: boolean }}',
  ' */',
  "function readRun(id) { return { id, done: false }; }",
  '/** @returns {string[]} */',
  "function listRuns() { return ['a']; }",
  'module.exports = { readRun, listRuns };',
  '',
].join('\n');

const ENTRY = [
  '// @ts-check',
  'module.exports = {',
  "  /** @returns {typeof import('./read').readRun} */",
  "  get readRun() { return require('./read').readRun; },",
  "  /** @returns {typeof import('./read').listRuns} */",
  "  get listRuns() { return require('./read').listRuns; },",
  '};',
  '',
].join('\n');

// a module folder (entry + implementation) with the given replacements; → the entry's path
function moduleDir(t, { implementation = IMPLEMENTATION, entry = ENTRY } = {}) {
  const dir = tmp(t, 'module-hash-178-');
  fs.writeFileSync(path.join(dir, 'read.js'), implementation);
  fs.writeFileSync(path.join(dir, 'index.js'), entry);
  return path.join(dir, 'index.js');
}

const hashOf = (t, changes) => contract().moduleHash(moduleDir(t, changes));

test('#178 a module hash is a hex string, the same for the same code in another folder', (t) => {
  const a = hashOf(t);
  assert.match(a, /^[0-9a-f]{8,}$/);
  assert.equal(hashOf(t), a);
});

test('#178 the hash does not change with a function body or its prose', (t) => {
  const before = hashOf(t);
  const body = IMPLEMENTATION.replace('return { id, done: false };', "return { id, done: id.startsWith('x') };");
  assert.equal(hashOf(t, { implementation: body }), before, 'a body change');
  const prose = IMPLEMENTATION.replace(' * Reads a run.', ' * Reads one run from the workspace.');
  assert.equal(hashOf(t, { implementation: prose }), before, 'a description change');
});

test('#178 the hash changes with a parameter type of an export, through typeof import', (t) => {
  const before = hashOf(t);
  const changed = IMPLEMENTATION.replace(' * @param {string} id', ' * @param {number} id');
  assert.notEqual(hashOf(t, { implementation: changed }), before);
});

test('#178 the hash changes with a return type of an export', (t) => {
  const before = hashOf(t);
  const changed = IMPLEMENTATION.replace('@returns {{ id: string, done: boolean }}', '@returns {{ id: string, done: boolean, steps: number }}');
  assert.notEqual(hashOf(t, { implementation: changed }), before);
});

// an implementation whose signature only names a @typedef, and takes a union
const NAMED = [
  '// @ts-check',
  '/** @typedef {{ id: string, done: boolean }} RunSummary */',
  '/**',
  " * @param {'queued' | 'running' | 'done'} status",
  ' * @returns {RunSummary}',
  ' */',
  "function readRun(status) { return { id: status, done: status === 'done' }; }",
  "function listRuns() { return ['a']; }",
  'module.exports = { readRun, listRuns };',
  '',
].join('\n');

test('#178 the hash changes with a property inside a named @typedef the signature only names', (t) => {
  const before = hashOf(t, { implementation: NAMED });
  const changed = NAMED.replace('{{ id: string, done: boolean }} RunSummary', '{{ id: string, done: string }} RunSummary');
  assert.notEqual(hashOf(t, { implementation: changed }), before);
});

test('#178 the same union in another order keeps the hash', (t) => {
  const before = hashOf(t, { implementation: NAMED });
  const reordered = NAMED.replace("'queued' | 'running' | 'done'", "'done' | 'queued' | 'running'");
  assert.equal(hashOf(t, { implementation: reordered }), before);
});

test('#178 the hash changes when the entry adds or renames an export', (t) => {
  const before = hashOf(t);
  const added = ENTRY.replace('};', "  /** @returns {typeof import('./read').readRun} */\n  get readOne() { return require('./read').readRun; },\n};");
  assert.notEqual(hashOf(t, { entry: added }), before, 'an added export');
  const renamed = ENTRY.replace('get listRuns()', 'get allRuns()');
  assert.notEqual(hashOf(t, { entry: renamed }), before, 'a renamed export');
});

test('#178 the first five modules have an entry, and the module hashes cover every entry', () => {
  const entries = contract().moduleEntries();
  for (const mod of FIRST_FIVE) assert.equal(typeof entries[mod], 'string', `${mod} has an entry`);
  const hashes = contract().moduleHashes();
  assert.deepEqual(Object.keys(hashes).sort(), Object.keys(entries).sort());
  for (const [mod, hash] of Object.entries(hashes)) assert.match(String(hash), /^[0-9a-f]{8,}$/, mod);
});

test('#178 the module hashes are committed next to the channel contract and current', () => {
  const { MODULES_FILE, FILE } = contract();
  assert.equal(path.dirname(MODULES_FILE), path.dirname(FILE), 'next to packages/contract/contract.json');
  assert.equal(fs.existsSync(MODULES_FILE), true, 'npm run contract wrote it');
  const committed = JSON.parse(fs.readFileSync(MODULES_FILE, 'utf8')).modules;
  assert.deepEqual(committed, contract().moduleHashes(), 'npm run contract was run after the last entry change');
  assert.equal(contract().checkModuleHashes(), null);
});

test('#178 a stale or missing module hash file is reported with what to do', (t) => {
  const dir = tmp(t, 'module-hash-file-178-');
  const file = path.join(dir, 'modules.json');
  const hashes = { backlog: 'aaaaaaaa', workspace: 'bbbbbbbb' };
  fs.writeFileSync(file, `${JSON.stringify({ modules: hashes }, null, 1)}\n`);
  assert.equal(contract().checkModuleHashes(file, hashes), null, 'current');
  const stale = contract().checkModuleHashes(file, { ...hashes, backlog: 'cccccccc' });
  assert.equal(typeof stale, 'string');
  assert.match(stale, /backlog/);
  assert.doesNotMatch(stale, /workspace/, 'only the stale module');
  assert.match(stale, /npm run contract/);
  const missing = contract().checkModuleHashes(path.join(dir, 'none.json'), hashes);
  assert.match(String(missing), /npm run contract/);
});
