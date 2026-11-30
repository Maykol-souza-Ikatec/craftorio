// #196: security:installTool through the service, in simulation (CRAFTORIO_SIMULATION_ONLY, never the network):
// it refuses, as a client error, a tool that does not install with Craftorio's download here (a CLI with no
// download, any tool on Windows) or one that does not apply to the project; a failed download's error comes back
// as the row's installError on the next security:tools read, and goes away after an install that works.
// The E2E hooks pin the machine: CRAFTORIO_E2E_PLATFORM (the install method of that platform),
// CRAFTORIO_E2E_CLI_MISSING (the CLI not found until a simulated install), CRAFTORIO_E2E_TOOL_DOWNLOAD_ERROR.
// A simulated install is remembered for the whole process (simulated-clis.js): the test that installs runs last.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService, gitRepo } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';

function withEnv(t, name, value) {
  const before = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  t.after(() => { if (before === undefined) delete process.env[name]; else process.env[name] = before; });
}

async function project(t) {
  const { api } = makeService(t);
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const rowOf = async (id) => (await api['security:tools']({ projectId: p.id })).tools.find((r) => r.id === id);
  const install = (toolId) => api['security:installTool']({ projectId: p.id, toolId });
  return { rowOf, install };
}

test('#196 security:installTool refuses a tool with no download install (the platform alerts\' gh) as a client error', async (t) => {
  withEnv(t, 'CRAFTORIO_E2E_PLATFORM', 'linux');
  const { install } = await project(t);
  await assert.rejects(() => install('platform-alerts'), (e) => e.status === 400);
});

test('#196 security:installTool refuses a tool that does not apply to the project (a later phase\'s Semgrep)', async (t) => {
  withEnv(t, 'CRAFTORIO_E2E_PLATFORM', 'linux');
  const { install } = await project(t);
  await assert.rejects(() => install('semgrep'), (e) => e.status === 400);
});

test('#196 Windows keeps winget: security:installTool refuses OSV-Scanner there', async (t) => {
  withEnv(t, 'CRAFTORIO_E2E_PLATFORM', 'win32');
  withEnv(t, 'CRAFTORIO_E2E_CLI_MISSING', 'osv-scanner');
  const { install } = await project(t);
  await assert.rejects(() => install('osv-scanner'), (e) => e.status === 400);
});

test('#196 a failed download: its error is the row\'s installError on the next read, then gone after an install that works', async (t) => {
  withEnv(t, 'CRAFTORIO_E2E_PLATFORM', 'linux');
  withEnv(t, 'CRAFTORIO_E2E_CLI_MISSING', 'osv-scanner');
  withEnv(t, 'CRAFTORIO_E2E_TOOL_DOWNLOAD_ERROR', 'HTTP 403 (API rate limit exceeded)');
  const { rowOf, install } = await project(t);

  const failed = await install('osv-scanner');
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'download_failed');
  let row = await rowOf('osv-scanner');
  assert.equal(row.state, 'not_installed');
  assert.equal(row.installDownload, true);
  assert.equal(String(row.installError).includes('HTTP 403 (API rate limit exceeded)'), true, String(row.installError));
  assert.match(String(row.installText), /github\.com\/google\/osv-scanner\/releases/);
  row = await rowOf('osv-scanner');
  assert.equal(String(row.installError).includes('HTTP 403'), true, 'kept across reads until it installs');

  delete process.env.CRAFTORIO_E2E_TOOL_DOWNLOAD_ERROR;
  const done = await install('osv-scanner');
  assert.equal(done.ok, true);
  row = await rowOf('osv-scanner');
  assert.notEqual(row.state, 'not_installed');
  assert.equal(row.installError, null);
});
