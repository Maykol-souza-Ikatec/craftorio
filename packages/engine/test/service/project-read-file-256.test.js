// @ts-check
// #256: the Security tab opens a finding's file in a read-only view, read through the engine. Acceptance tests
// written before the code. Assumed contract:
// - channel `projects:read-file` (renderer `readProjectFolderFile`), params { projectId, file }: `file` relative to the
//   project's folder, forward slashes;
// - a file inside the folder resolves { text } (its content; optional truncated / binary flags are not checked);
// - a file that does not exist resolves { missing: true } (no rejection);
// - a path escaping the folder (`../outside.txt`, `src/../../outside.txt`, an absolute path outside) rejects;
// - after the review: a link inside the folder pointing outside rejects; a binary file is { binary: true } with no
//   text; a file over the read limit (about 1 MiB) is its beginning with { truncated: true };
// - redact: true (a file with a secret finding) hides a private key's body and keeps every other
//   line at its number (the file view marks findings by line number); without it the text is the file's.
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

test('#256 projects:read-file: a link inside the folder pointing to a file outside it is refused', async (t) => {
  const { api, project, folder, outside } = await projectWithFiles(t);
  try {
    fs.symlinkSync(outside, path.join(folder, 'src', 'link.txt'), 'file');
  } catch (e) {
    // Windows without the right to create links: nothing to check on this machine
    if (e.code === 'EPERM' || e.code === 'EACCES') return t.skip('this machine cannot create a symbolic link');
    throw e;
  }
  await assert.rejects(Promise.resolve().then(() => api['projects:read-file']({ projectId: project.id, file: 'src/link.txt' })));
});

test('#256 projects:read-file: a binary file resolves { binary: true } without its bytes as text', async (t) => {
  const { api, project, folder } = await projectWithFiles(t);
  fs.writeFileSync(path.join(folder, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]));
  const out = await api['projects:read-file']({ projectId: project.id, file: 'logo.png' });
  assert.equal(out.binary, true);
  assert.notEqual(out.missing, true);
  assert.equal(String(out.text || '').includes('PNG'), false, 'no text of a binary file');
});

// a deploy key file: a private key block (put together at run time, so no secret scanner flags this file) between
// numbered lines, and a Stripe-like token further down
const KEY_BODY = ['MIIEpAIBAAKCAQEAREADFILEBODYONEqwertyuiop', 'READFILEBODYTWOasdfghjklzxcvbnm012345678', 'READFILEBODYTHREEpoiuytrewqlkjhgfdsa9876'];
const TOKEN = ['sk', 'live', '51ReadFileQwErTy0987654321'].join('_');
const KEYED = [
  '# deploy key of the staging box',
  '',
  `-----BEGIN RSA ${'PRIVATE KEY'}-----`,
  ...KEY_BODY,
  `-----END RSA ${'PRIVATE KEY'}-----`,
  'after the key',
  '',
  `const STRIPE = "${TOKEN}";`,
  'last line',
].join('\n');

test('#256 projects:read-file with redact: true hides a private key\'s body, every other line keeps its number', async (t) => {
  const { api, project, folder } = await projectWithFiles(t);
  fs.mkdirSync(path.join(folder, 'deploy'));
  fs.writeFileSync(path.join(folder, 'deploy', 'id_rsa'), KEYED);
  const out = await api['projects:read-file']({ projectId: project.id, file: 'deploy/id_rsa', redact: true });
  const text = String(out.text);
  // (the token's masking is the file view's: the baseline may leave it)
  assert.deepEqual(KEY_BODY.map((s) => text.includes(s)), [false, false, false], 'no line of the key\'s body');
  const lines = text.split('\n');
  assert.equal(lines.length, KEYED.split('\n').length, 'as many lines as the file');
  assert.deepEqual([lines[0], lines[7], lines[10]], ['# deploy key of the staging box', 'after the key', 'last line'], 'the lines around the key stay at their numbers (1, 8, 11)');
});

test('#256 projects:read-file without redact gives the file as it is', async (t) => {
  const { api, project, folder } = await projectWithFiles(t);
  fs.mkdirSync(path.join(folder, 'deploy'));
  fs.writeFileSync(path.join(folder, 'deploy', 'id_rsa'), KEYED);
  const out = await api['projects:read-file']({ projectId: project.id, file: 'deploy/id_rsa' });
  assert.equal(out.text === KEYED, true);
});

test('#256 projects:read-file: a file over the size limit resolves its beginning with { truncated: true }', async (t) => {
  const { api, project, folder } = await projectWithFiles(t);
  // 2 MiB of text lines (the read stops before: about 1 MiB, the limit of the file view)
  const line = 'const filler = "0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnop";\n';
  const big = line.repeat(Math.ceil((2 * 1024 * 1024) / line.length));
  fs.writeFileSync(path.join(folder, 'src', 'big.js'), `// first line of big.js\n${big}`);
  const out = await api['projects:read-file']({ projectId: project.id, file: 'src/big.js' });
  assert.equal(out.truncated, true);
  assert.equal(String(out.text).startsWith('// first line of big.js\n'), true, 'the beginning of the file is read');
  assert.equal(String(out.text).length < big.length, true, 'not the whole file');
});
