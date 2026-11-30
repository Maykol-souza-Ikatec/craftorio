// #196: the Security tab's row of a missing OSV-Scanner or gitleaks (security-tools.js rowOf) offers the one-click
// install where there is no package manager command (Linux, macOS without Homebrew), not only prose; Windows keeps
// its winget command. A download that failed keeps the prose (with the releases link) and adds the error.
// The contract this file pins:
// - rowOf's `facts.install` takes two more fields: `download` (install-commands.js installDownload: the tool
//   installs with tool-download.js) and `error` (the last download's error, a sentence, or null);
// - a not_installed row gets `installDownload` (true when the install is a download and there is no command,
//   else false) and `installError` (the error, else null), next to installCommand / installText / installTextKey;
//   installText stays the prose (and installTextKey its catalog key) when the install is a download.
// The facts are built here from install-commands.js as the service (security:tools) builds them, with the platform
// and Homebrew injected.
const test = require('node:test');
const assert = require('node:assert/strict');
const installs = require('../../domains/machine/install-commands');
const tools = require('../../domains/security/security-tools');

// what detect() says of a project with a lock file and a git repository: OSV-Scanner and gitleaks apply
const DETECTED = { exists: true, npmLock: null, packageManager: null, lockfiles: ['go.mod'], git: true, platform: null, host: '', repo: '', dockerfile: null, workflows: false, electron: false, code: null, web: false };
const toolOf = (id) => tools.toolsFor(DETECTED).find((x) => x.id === id);
const RELEASES = { 'osv-scanner': 'https://github.com/google/osv-scanner/releases', gitleaks: 'https://github.com/gitleaks/gitleaks/releases' };

function installFacts(id, platform, opts = {}) {
  const download = typeof installs.installDownload === 'function' ? installs.installDownload(id, platform, opts) : undefined;
  return { command: installs.installCommand(id, platform, opts), text: installs.installHint(id, platform, opts), textKey: installs.installHintKey(id, platform, opts), download };
}
const missingRow = (id, platform, opts, error) => tools.rowOf(toolOf(id), { installed: false, install: { ...installFacts(id, platform, opts), ...(error ? { error } : {}) } });

test('#196 Linux: a missing OSV-Scanner or gitleaks row offers the download install, with the prose and its link', () => {
  for (const id of ['osv-scanner', 'gitleaks']) {
    const row = missingRow(id, 'linux');
    assert.equal(row.state, 'not_installed', id);
    assert.equal(row.installDownload, true, `${id}: the Install button, not only prose`);
    assert.equal(row.installCommand, null, id);
    assert.ok(String(row.installText).includes(RELEASES[id]), `${id}: ${row.installText}`);
    assert.equal(row.installError, null, id);
  }
});

test('#196 macOS without Homebrew: the same download install instead of "needs Homebrew" only', () => {
  for (const id of ['osv-scanner', 'gitleaks']) {
    const row = missingRow(id, 'darwin', { brew: false });
    assert.equal(row.installDownload, true, id);
    assert.equal(row.installCommand, null, id);
  }
});

test('#196 Windows keeps winget: the row carries the command, no download', () => {
  for (const id of ['osv-scanner', 'gitleaks']) {
    const row = missingRow(id, 'win32');
    assert.match(String(row.installCommand), /^winget install /, id);
    assert.equal(row.installDownload, false, id);
  }
});

test('#196 a download that failed keeps the prose with the link and adds the error', () => {
  const error = 'The download failed: HTTP 403 (API rate limit exceeded).';
  const row = missingRow('osv-scanner', 'linux', {}, error);
  assert.equal(row.installError, error);
  assert.ok(String(row.installText).includes(RELEASES['osv-scanner']), String(row.installText));
});

test('#196 an installed tool\'s row offers no install', () => {
  const row = tools.rowOf(toolOf('gitleaks'), { installed: true });
  assert.equal(row.state, 'never');
  assert.equal(row.installDownload, false);
  assert.equal(row.installError, null);
});
