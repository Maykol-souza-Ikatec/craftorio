// build-cache.js's slots (#200, developer's tests): one slot per checkout under machine-slot locks, the
// previous checkout's path crates cleaned or the slot emptied, the toolchain lock shared with the prune;
// cargo-affected.js's pathCrates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { claimTargetSlot, pruneBuildCache } = require('../../engine/build-cache');
const { pathCrates } = require('../../engine/cargo-affected');
const { tryTake } = require('../../engine/machine-slot');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-cache-slots-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('#200 claimTargetSlot: two checkouts at once get two slots; a released slot is taken again', async (t) => {
  const targetDir = path.join(tmp(t), 'proj', '1.83.0-host');
  const a = await claimTargetSlot({ targetDir, checkout: '/w/a' });
  const b = await claimTargetSlot({ targetDir, checkout: '/w/b' });
  assert.equal(path.basename(a.dir), 'slot-0');
  assert.equal(path.basename(b.dir), 'slot-1');
  assert.ok(fs.existsSync(path.join(targetDir, 'slot-0.slot')));
  a.release();
  const c = await claimTargetSlot({ targetDir, checkout: '/w/a' });
  assert.equal(path.basename(c.dir), 'slot-0');
  b.release(); c.release();
});

test('#200 claimTargetSlot: another checkout\'s slot gets `cargo clean -p` of the path crates', async (t) => {
  const targetDir = path.join(tmp(t), 'proj', 'tc');
  (await claimTargetSlot({ targetDir, checkout: '/w/a' })).release();
  fs.writeFileSync(path.join(targetDir, 'slot-0', 'dep.rlib'), 'x');
  const calls = [];
  const run = async (cmd, args) => { calls.push([cmd, ...args].join(' ')); return { code: 0 }; };
  const s = await claimTargetSlot({ targetDir, checkout: '/w/b', run, workspaceCrates: async () => ['b', 'a', 'a'] });
  assert.deepEqual(calls, ['cargo clean -p a -p b']);
  assert.ok(fs.existsSync(path.join(s.dir, 'dep.rlib')), 'the dependencies stay');
  s.release();
});

for (const [name, opts] of [
  ['the crates cannot be named', { workspaceCrates: async () => [] }],
  ['cargo clean fails', { workspaceCrates: async () => ['a'], run: async () => ({ code: 101 }) }],
  ['naming the crates throws', { workspaceCrates: async () => { throw new Error('no cargo'); } }],
]) {
  test(`#200 claimTargetSlot: the slot is emptied when ${name}`, async (t) => {
    const targetDir = path.join(tmp(t), 'proj', 'tc');
    (await claimTargetSlot({ targetDir, checkout: '/w/a' })).release();
    fs.writeFileSync(path.join(targetDir, 'slot-0', 'dep.rlib'), 'x');
    const s = await claimTargetSlot({ targetDir, checkout: '/w/b', ...opts });
    assert.equal(path.basename(s.dir), 'slot-0');
    assert.deepEqual(fs.readdirSync(s.dir), ['.craftorio-checkout']);
    s.release();
  });
}

// Review (#200): emptying the slot fails halfway (a file busy: EBUSY on Windows). Whatever was already
// removed (the checkout mark too), the next claim by another checkout must still clean or empty it,
// never take the half-emptied slot as its own. fs.rmSync fails on a stale file once the mark is gone.
test('#200 claimTargetSlot: after an emptying that failed halfway, the next checkout still gets the slot emptied', async (t) => {
  const targetDir = path.join(tmp(t), 'proj', 'tc');
  (await claimTargetSlot({ targetDir, checkout: '/w/a' })).release();
  const slot = path.join(targetDir, 'slot-0');
  const stale = Array.from({ length: 10 }, (_, i) => `stale-${i}.rlib`);
  for (const f of stale) fs.writeFileSync(path.join(slot, f), 'x');
  const mark = path.join(slot, '.craftorio-checkout');
  const realRm = fs.rmSync;
  let failed = false;
  t.mock.method(fs, 'rmSync', (p, ...rest) => {
    if (!failed && /stale-\d+\.rlib$/.test(String(p)) && !fs.existsSync(mark)) {
      failed = true;
      throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${p}'`), { code: 'EBUSY' });
    }
    return realRm(p, ...rest);
  });
  const b = await claimTargetSlot({ targetDir, checkout: '/w/b', workspaceCrates: async () => [] });
  if (b) b.release();
  t.mock.restoreAll();
  const c = await claimTargetSlot({ targetDir, checkout: '/w/c', workspaceCrates: async () => [] });
  assert.ok(c, 'a slot is claimed');
  assert.deepEqual(fs.readdirSync(c.dir).filter((n) => n.endsWith('.rlib')), []);
  c.release();
});

test('#200 claimTargetSlot: while the toolchain lock is held (the prune deleting it) no slot is claimed', async (t) => {
  const targetDir = path.join(tmp(t), 'proj', 'tc');
  fs.mkdirSync(targetDir, { recursive: true });
  const held = tryTake('tc', { dir: path.dirname(targetDir), maxHoldMs: Infinity, inherit: '' });
  assert.ok(held.release);
  assert.equal(await claimTargetSlot({ targetDir, checkout: '/w/a', waitMs: 50 }), null);
  held.release();
  const s = await claimTargetSlot({ targetDir, checkout: '/w/a', waitMs: 50 });
  assert.ok(s);
  s.release();
});

test('#200 pruneBuildCache: a toolchain dir with a held slot keeps it, its free slots go', async (t) => {
  const cacheDir = tmp(t);
  const targetDir = path.join(cacheDir, 'proj', 'tc');
  const a = await claimTargetSlot({ targetDir, checkout: '/w/a' });
  const b = await claimTargetSlot({ targetDir, checkout: '/w/b' });
  b.release();
  const r = pruneBuildCache({ cacheDir, maxBytes: 0 });
  assert.equal(r.kept, 1);
  assert.ok(fs.existsSync(a.dir));
  assert.equal(fs.existsSync(path.join(targetDir, 'slot-1')), false);
  a.release();
  pruneBuildCache({ cacheDir, maxBytes: 0 });
  assert.equal(fs.existsSync(targetDir), false);
});

test('#200 pathCrates: the packages without a registry source; without a lock, members and path deps', async () => {
  const graph = { packages: [{ name: 'app', source: null }, { name: 'vendored', source: null }, { name: 'serde', source: 'registry+https://x' }] };
  const seen = [];
  const run = async (_cmd, args) => { seen.push(args.at(-1)); return { code: 0, output: JSON.stringify(graph) }; };
  assert.deepEqual(await pathCrates('/w', { run }), ['app', 'vendored']);
  assert.deepEqual(seen, ['--frozen']);
  const members = { packages: [{ name: 'app', dependencies: [{ name: 'util', path: '/w/util' }, { name: 'serde' }] }] };
  const run2 = async (_cmd, args) => (args.includes('--frozen') ? { code: 101, output: '' } : { code: 0, output: JSON.stringify(members) });
  assert.deepEqual(await pathCrates('/w', { run: run2 }), ['app', 'util']);
  assert.deepEqual(await pathCrates('/w', { run: async () => ({ code: 101, output: '' }) }), []);
});
