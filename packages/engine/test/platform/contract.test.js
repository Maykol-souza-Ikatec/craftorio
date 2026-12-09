// #178: the platform module's contract (packages/engine/domains/platform/index.js, the machine and its CLIs):
// every export called with a fixture, its result checked against its declared type (helpers/module-contract.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { allowanceOf, checkContract } = require('../helpers/module-contract');

const ENTRY = path.join(__dirname, '..', '..', 'domains', 'platform', 'index.js');

test('#178 the platform entry keeps its contract', async (t) => {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'platform-contract-178-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 }));
  const fixtures = {
    cliConfigDirs: { args: [home] },
    installCommand: { args: ['git', 'linux'] },
    installHint: { args: ['git', 'linux'] },
    insideFolder: { args: [path.join(home, 'a', 'b'), home] },
    nativeBinaryPath: { args: ['craftorio-ctl', { isPackaged: false, platform: 'linux' }] },
    pathKey: { args: [path.join(home, 'A'), 'win32'] },
    psQuote: { args: ["it's"] },
    samePath: { args: [home, path.join(home, '.')] },
    shQuote: { args: ["it's"] },
    tokenCheck: { args: ['ghp_example'] },
  };
  const r = await checkContract({ entryFile: ENTRY, fixtures, allowance: allowanceOf('platform') });
  assert.deepEqual(r.problems, []);
});
