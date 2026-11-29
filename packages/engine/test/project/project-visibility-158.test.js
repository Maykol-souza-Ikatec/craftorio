// #158: the repository's visibility is cached with the project (projects.updateProject's `repoVisibility`:
// { value, repo, at }); a value that is no known visibility (including 'unknown') clears it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const load = () => require('../../domains/project/projects');
const REPO = 'https://github.com/acme/shop';

async function imported(t) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'projects-158-'));
  t.after(() => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {} });
  const p = await load().createProject(dir, { name: 'Shop', repo: REPO, folder: path.join(dir, 'shop') });
  return { dir, id: p.id };
}

test('#158 updateProject keeps a known visibility with its repository and time', async (t) => {
  const { dir, id } = await imported(t);
  load().updateProject(dir, id, { repoVisibility: { value: 'Public', repo: REPO, at: '2026-11-29T10:00:00.000Z' } });
  assert.deepEqual(load().readProject(dir, id).repoVisibility, { value: 'public', repo: REPO, at: '2026-11-29T10:00:00.000Z' });
});

test('#158 updateProject: an unknown or invalid visibility clears the cached one', async (t) => {
  const { dir, id } = await imported(t);
  load().updateProject(dir, id, { repoVisibility: { value: 'private', repo: REPO, at: '2026-11-29T10:00:00.000Z' } });
  load().updateProject(dir, id, { repoVisibility: { value: 'unknown', repo: REPO } });
  assert.equal(load().readProject(dir, id).repoVisibility ?? null, null);
  load().updateProject(dir, id, { repoVisibility: { value: 'private', repo: REPO, at: '2026-11-29T10:00:00.000Z' } });
  load().updateProject(dir, id, { repoVisibility: null });
  assert.equal(load().readProject(dir, id).repoVisibility ?? null, null);
});

test('#158 updateProject without repoVisibility leaves the cached one', async (t) => {
  const { dir, id } = await imported(t);
  load().updateProject(dir, id, { repoVisibility: { value: 'internal', repo: REPO, at: '2026-11-29T10:00:00.000Z' } });
  load().updateProject(dir, id, { name: 'Shop 2' });
  assert.equal(load().readProject(dir, id).repoVisibility.value, 'internal');
});
