// #443, packages/engine/control/index.js: control/endpoint.json appears whole or not at all. Its readers
// (scripts/ctl.js, craftorio-ctl, an outside session) wait for the file to exist and parse it at once: a file
// written in place exists empty for a moment, and they fail with "Unexpected end of JSON input". So the
// channel writes it to a temp file (mode 0600 already) and renames it over the old one; it never opens
// endpoint.json itself for writing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService } = require('../service/helpers');
const { createControlChannel } = require('../../control');

test('#443 control channel: endpoint.json is never written in place, only renamed from a whole temp file', async (t) => {
  const { service } = makeService(t);
  const file = path.join(service.workspace().root, 'control', 'endpoint.json');
  const written = [];
  const writeFileSync = fs.writeFileSync;
  const openSync = fs.openSync;
  t.mock.method(fs, 'writeFileSync', function (target, ...rest) {
    if (typeof target === 'string') written.push(path.resolve(target));
    return writeFileSync.call(this, target, ...rest);
  });
  t.mock.method(fs, 'openSync', function (target, flags, ...rest) {
    if (typeof target === 'string' && flags && flags !== 'r') written.push(path.resolve(target));
    return openSync.call(this, target, flags, ...rest);
  });
  const control = createControlChannel({ service });
  t.after(() => control.stop());
  service.api['settings:set']({ controlChannel: true });
  await control.update();
  t.mock.restoreAll();

  assert.equal(written.includes(path.resolve(file)), false, `endpoint.json is not opened for writing: ${written.join(', ')}`);
  const endpoint = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.match(endpoint.token, /^[0-9a-f]{64}$/);
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter((f) => f.endsWith('.tmp')), [], 'no temp file is left');
});
