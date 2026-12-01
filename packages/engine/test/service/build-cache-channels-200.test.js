// packages/engine/service/channels/storage.js (#200): buildCache:info (method buildCacheInfo) and
// buildCache:clear (method clearBuildCache), Settings' Rust build cache size and "Clear". The toolchain
// dirs are made directly on disk (<ws.cache>/cargo/<project>/<toolchain>/debug/*.rlib), not by a build.
// Acceptance tests written before the code.
//
// Contract (packages/engine/engine/build-cache.js):
// - buildCache:info → buildCacheInfo(<ws.cache>/cargo) = { dir, entries (toolchain dirs), bytes }
// - buildCache:clear → pruneBuildCache({ cacheDir, maxBytes: 0 }) → { removed (number of dirs removed),
//   freedBytes, ...buildCacheInfo } (entries 0 afterwards)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const { createService } = require('../../service');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-cache-channels-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

function makeService(t) {
  process.env.CRAFTORIO_SIMULATION_ONLY = '1';
  const service = createService({ host: { trashItem: async () => {}, appVersion: '9.9.9', isPackaged: false, userDataDir: tmp(t) } });
  t.after(() => service.shutdown());
  const ws = setupWorkspace(tmp(t), { persist: false });
  service.setWorkspace(ws);
  return { service, ws };
}

function seed(ws, project, tc, bytes) {
  const dir = path.join(ws.cache, 'cargo', project, tc);
  fs.mkdirSync(path.join(dir, 'debug'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'debug', 'x.rlib'), Buffer.alloc(bytes));
  return dir;
}

test('#200 the manifest declares buildCache:info and buildCache:clear with their methods', (t) => {
  const { service } = makeService(t);
  const byChannel = Object.fromEntries(service.manifest.filter((e) => e.channel).map((e) => [e.channel, e.method]));
  assert.equal(byChannel['buildCache:info'], 'buildCacheInfo');
  assert.equal(byChannel['buildCache:clear'], 'clearBuildCache');
});

test('#200 buildCache:info is empty on a new workspace, then counts the toolchain dirs and their bytes', async (t) => {
  const { service, ws } = makeService(t);
  assert.equal(typeof service.api['buildCache:info'], 'function');
  const empty = await service.api['buildCache:info']();
  assert.equal(empty.dir, path.join(ws.cache, 'cargo'));
  assert.equal(empty.entries, 0);
  assert.equal(empty.bytes, 0);

  seed(ws, 'p', '1.83.0-x86_64-unknown-linux-gnu', 1000);
  seed(ws, 'q', '1.83.0-x86_64-unknown-linux-gnu', 2500);
  const info = await service.api['buildCache:info']();
  assert.equal(info.entries, 2);
  assert.equal(info.bytes, 3500);
});

test('#200 buildCache:clear removes every toolchain dir and says how many and how much', async (t) => {
  const { service, ws } = makeService(t);
  assert.equal(typeof service.api['buildCache:clear'], 'function');
  const a = seed(ws, 'p', 'tc-a', 1000);
  const b = seed(ws, 'q', 'tc-b', 2500);
  const r = await service.api['buildCache:clear']();
  assert.equal(Number.isInteger(r.removed), true);
  assert.equal(r.removed, 2);
  assert.equal(r.freedBytes, 3500);
  assert.equal(r.entries, 0);
  assert.equal(fs.existsSync(a), false);
  assert.equal(fs.existsSync(b), false);
  const after = await service.api['buildCache:info']();
  assert.equal(after.entries, 0);
  assert.equal(after.bytes, 0);
});
