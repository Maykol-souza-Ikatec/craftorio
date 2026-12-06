// #304 (review): the wizard's Finish sends one projects:update patch; a new documents repository
// ({ docs: { mode: 'new' } }) is refused (Craftorio does not create it yet, and never in a simulated run), but the
// rest of the patch (kind, workflows) is saved before the refusal reaches the wizard's toast.
// Seam: the service channel projects:update (packages/engine/service/channels/projects.js), read back with projects:list.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const { createService } = require('../../service');

function service(t) {
  process.env.CRAFTORIO_SIMULATION_ONLY = '1';
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'projects-docs-new-304-'));
  const s = createService({ host: { trashItem: async () => {}, appVersion: '9.9.9', isPackaged: false } });
  // the service closes its index before the folder goes (hooks run in the order they are added)
  t.after(() => s.shutdown());
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }));
  s.setWorkspace(setupWorkspace(path.join(base, 'ws'), { persist: false }));
  return s.api;
}

async function refusal(fn) {
  try { await fn(); } catch (e) { return String(e.message); }
  return null;
}

const NEW_DOCS = { mode: 'new', name: 'shop-docs-new', visibility: 'private' };
const listed = async (api, id) => (await api['projects:list']()).find((p) => p.id === id);

test('#304 projects:update saves the rest of the patch, then refuses a new documents repository', async (t) => {
  const api = service(t);
  const p = await api['projects:create']({ name: 'Shop' });
  const message = await refusal(() => api['projects:update']({ id: p.id, patch: { kind: 'backend', docs: NEW_DOCS } }));
  const saved = await listed(api, p.id);
  assert.equal(message !== null, true, 'a new documents repository is refused');
  assert.match(message, /simulat/i);
  assert.deepEqual([saved?.kind, saved?.docs?.mode ?? 'project'], ['backend', 'project']);
});

test('#304 projects:update with only a new documents repository writes nothing', async (t) => {
  const api = service(t);
  const p = await api['projects:create']({ name: 'Shop' });
  const before = JSON.stringify(await listed(api, p.id));
  const message = await refusal(() => api['projects:update']({ id: p.id, patch: { docs: NEW_DOCS } }));
  assert.equal(message !== null, true, 'a new documents repository is refused');
  assert.equal(JSON.stringify(await listed(api, p.id)), before);
});

test('#304 projects:update still saves a documents location it accepts (local only) with the rest of the patch', async (t) => {
  const api = service(t);
  const p = await api['projects:create']({ name: 'Shop' });
  await api['projects:update']({ id: p.id, patch: { kind: 'frontend', docs: { mode: 'local' } } });
  const saved = await listed(api, p.id);
  assert.deepEqual([saved?.kind, saved?.docs?.mode], ['frontend', 'local']);
});
