// @ts-check
// #256: the Security tab opens a finding's file in a read-only view, read through the engine. Acceptance tests
// written before the code. Assumed contract:
// - channel `projects:read-file` (renderer `readProjectFile`), params { projectId, file }: `file` relative to the
//   project's folder, forward slashes;
// - a file inside the folder resolves { text } (its content; optional truncated / binary flags are not checked);
// - a file that does not exist resolves { missing: true } (no rejection);
// - a path escaping the folder (`../outside.txt`, `src/../../outside.txt`, an absolute path outside) rejects.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeService } = require('./helpers');

const BILLING = [
  "'use strict';",
  '',
  'function charge(amount) {',
  '  return amount * 100;',
  '}',
  '',
  'module.exports = { charge };',
  '',
].join('\n');

// a project on a temporary folder holding src/billing.js, with a real file next to the folder (outside.txt)
async function projectWithFiles(t) {
  const { api } = makeService(t);
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'read-file-256-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const folder = path.join(parent, 'proj');
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'src', 'billing.js'), BILLING);
  const outside = path.join(parent, 'outside.txt');
  fs.writeFileSync(outside, 'NOT FOR THE PROJECT\n');
  const project = await api['projects:create']({ name: 'Read file', folder });
  assert.equal(typeof api['projects:read-file'], 'function', 'the channel projects:read-file exists');
  return { api, project, folder, outside };
}

test('#256 projects:read-file: a file inside the project\'s folder resolves its text', async (t) => {
  const { api, project } = await projectWithFiles(t);
  const out = await api['projects:read-file']({ projectId: project.id, file: 'src/billing.js' });
  assert.equal(out.text, BILLING);
  assert.notEqual(out.missing, true);
});

test('#256 projects:read-file: a file that does not exist resolves { missing: true }, no rejection', async (t) => {
  const { api, project } = await projectWithFiles(t);
  const out = await api['projects:read-file']({ projectId: project.id, file: 'src/gone.js' });
  assert.equal(out.missing, true);
  assert.equal(typeof out.text === 'string' && out.text.length > 0, false, 'no text for a missing file');
});

test('#256 projects:read-file: "../outside.txt" (a real file next to the folder) is refused', async (t) => {
  const { api, project } = await projectWithFiles(t);
  await assert.rejects(Promise.resolve().then(() => api['projects:read-file']({ projectId: project.id, file: '../outside.txt' })));
  await assert.rejects(Promise.resolve().then(() => api['projects:read-file']({ projectId: project.id, file: 'src/../../outside.txt' })));
});

test('#256 projects:read-file: an absolute path to a file outside the folder is refused', async (t) => {
  const { api, project, outside } = await projectWithFiles(t);
  await assert.rejects(Promise.resolve().then(() => api['projects:read-file']({ projectId: project.id, file: outside })));
  await assert.rejects(Promise.resolve().then(() => api['projects:read-file']({ projectId: project.id, file: outside.replace(/\\/g, '/') })));
});
