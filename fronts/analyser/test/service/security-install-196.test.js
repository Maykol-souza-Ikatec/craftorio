// #196: the Security tab's service on a Linux engine: a missing OSV-Scanner (the E2E hook hides it) is offered the
// one-click download install (security:tools' row has installDownload, with the prose kept as installText), and
// the install itself is a channel of its own.
// The contract this file pins:
// - security:tools' rows carry `installDownload` (boolean) and `installError` (string or null) (security-tools.js
//   rowOf, #196), declared in the row's schema;
// - a new channel `security:installTool` (renderer method installSecurityTool) with params { projectId, toolId }
//   and a declared result (tool-download.js installTool's { ok, path?, reason?, error? }).
// The Linux row test runs on a Linux machine only (CI's Ubuntu job): the service reads process.platform.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService, gitRepo } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';

function withEnv(t, name, value) {
  const before = process.env[name];
  process.env[name] = value;
  t.after(() => { if (before === undefined) delete process.env[name]; else process.env[name] = before; });
}

test('#196 security:installTool is declared, with its params and result schemas and the installSecurityTool method', (t) => {
  const { service } = makeService(t);
  const entry = service.manifest.find((e) => e.channel === 'security:installTool');
  assert.ok(entry, 'the channel exists');
  assert.equal(entry.method, 'installSecurityTool');
  assert.ok(entry.schema?.params && entry.schema?.result, 'schema.params and schema.result');
});

test('#196 Linux: security:tools offers a missing OSV-Scanner the download install, the prose kept', { skip: process.platform !== 'linux' ? 'the service reads process.platform: Linux only' : false }, async (t) => {
  withEnv(t, 'CRAFTORIO_E2E_CLI_MISSING', 'osv-scanner');
  const { api } = makeService(t);
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const row = (await api['security:tools']({ projectId: p.id })).tools.find((r) => r.id === 'osv-scanner');
  assert.equal(row.state, 'not_installed');
  assert.equal(row.installDownload, true);
  assert.equal(row.installCommand, null);
  assert.match(String(row.installText), /github\.com\/google\/osv-scanner\/releases/);
});
