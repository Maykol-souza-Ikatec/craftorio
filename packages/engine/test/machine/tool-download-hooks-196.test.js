// #196 (developer's tests): the E2E hooks of the Security tab's download install (engine/simulation.js
// e2ePlatform, e2eDownloadError) only answer in a simulation, and install-commands.js's macOS prose for a
// downloaded tool is the releases one, not "needs Homebrew".
const test = require('node:test');
const assert = require('node:assert/strict');
const { e2eDownloadError, e2ePlatform } = require('../../engine/simulation');
const installs = require('../../domains/machine/install-commands');

const SIM = { CRAFTORIO_SIMULATION_ONLY: '1' };

test('#196 e2ePlatform: the hook\'s platform in a simulation, process.platform otherwise or for an unknown value', () => {
  assert.equal(e2ePlatform({ ...SIM, CRAFTORIO_E2E_PLATFORM: 'linux' }), 'linux');
  assert.equal(e2ePlatform({ ...SIM, CRAFTORIO_E2E_PLATFORM: 'darwin' }), 'darwin');
  assert.equal(e2ePlatform({ CRAFTORIO_E2E_PLATFORM: 'linux' }), process.platform);
  assert.equal(e2ePlatform({ ...SIM, CRAFTORIO_E2E_PLATFORM: 'beos' }), process.platform);
  assert.equal(e2ePlatform(SIM), process.platform);
});

test('#196 e2eDownloadError: the message in a simulation, null otherwise', () => {
  assert.equal(e2eDownloadError({ ...SIM, CRAFTORIO_E2E_TOOL_DOWNLOAD_ERROR: 'checksum mismatch' }), 'checksum mismatch');
  assert.equal(e2eDownloadError({ CRAFTORIO_E2E_TOOL_DOWNLOAD_ERROR: 'checksum mismatch' }), null);
  assert.equal(e2eDownloadError({ ...SIM, CRAFTORIO_E2E_TOOL_DOWNLOAD_ERROR: '  ' }), null);
});

test('#196 macOS without Homebrew: a downloaded tool\'s prose is the releases link, keyed setup.install_text', () => {
  for (const [id, url] of [['osv-scanner', 'github.com/google/osv-scanner/releases'], ['gitleaks', 'github.com/gitleaks/gitleaks/releases']]) {
    const hint = installs.installHint(id, 'darwin', { brew: false });
    assert.ok(hint.includes(url), hint);
    assert.doesNotMatch(hint, /needs Homebrew/);
    assert.equal(installs.installHintKey(id, 'darwin', { brew: false }), `setup.install_text.${id}`);
  }
});
