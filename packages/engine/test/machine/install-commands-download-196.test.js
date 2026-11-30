// #196: packages/engine/domains/machine/install-commands.js says which missing tool installs with Craftorio's own
// download (tool-download.js) instead of a package manager command: OSV-Scanner and gitleaks on Linux and on
// macOS without Homebrew. macOS with Homebrew keeps brew, Windows keeps winget; the other CLIs are unchanged.
// The contract this file pins: a new export installDownload(id, platform = process.platform, { brew } = {}) →
// true when `id` installs by download on that platform, else false. `brew` is injected as for installCommand.
// The download is never a shell command: installCommands' strings (what the 'command' terminal may run) stay as
// they are.
const test = require('node:test');
const assert = require('node:assert/strict');
const installs = require('../../domains/machine/install-commands');

const DOWNLOADED = ['osv-scanner', 'gitleaks'];

test('#196 installDownload: OSV-Scanner and gitleaks install by download on Linux', () => {
  assert.equal(typeof installs.installDownload, 'function');
  for (const id of DOWNLOADED) assert.equal(installs.installDownload(id, 'linux'), true, id);
});

test('#196 installDownload: on macOS without Homebrew too; with Homebrew they keep the brew command', () => {
  assert.equal(typeof installs.installDownload, 'function');
  for (const id of DOWNLOADED) {
    assert.equal(installs.installDownload(id, 'darwin', { brew: false }), true, `${id} without Homebrew`);
    assert.equal(installs.installDownload(id, 'darwin', { brew: true }), false, `${id} with Homebrew`);
    assert.equal(installs.installCommand(id, 'darwin', { brew: true }), `brew install ${id}`);
  }
});

test('#196 installDownload: Windows keeps winget', () => {
  assert.equal(typeof installs.installDownload, 'function');
  for (const id of DOWNLOADED) {
    assert.equal(installs.installDownload(id, 'win32'), false, id);
    assert.match(installs.installCommand(id, 'win32'), /^winget install /, id);
  }
});

test('#196 installDownload: the other CLIs are not downloaded (gh, git, glab, claude, codex, grok)', () => {
  assert.equal(typeof installs.installDownload, 'function');
  for (const id of ['gh', 'git', 'glab', 'claude', 'codex', 'grok']) {
    for (const platform of ['linux', 'darwin', 'win32']) assert.equal(installs.installDownload(id, platform, { brew: false }), false, `${id} on ${platform}`);
  }
});

test('#196 installHint on macOS without Homebrew: the prose with the releases link, no longer "needs Homebrew" (Settings › Agents and CLIs, the unverified secrets note)', () => {
  const links = { 'osv-scanner': 'https://github.com/google/osv-scanner/releases', gitleaks: 'https://github.com/gitleaks/gitleaks/releases' };
  for (const id of DOWNLOADED) {
    const hint = String(installs.installHint(id, 'darwin', { brew: false }));
    assert.equal(hint.includes(links[id]), true, `${id}: ${hint}`);
    assert.doesNotMatch(hint, /Homebrew/i, `${id}: ${hint}`);
    assert.equal(installs.installHintKey(id, 'darwin', { brew: false }), installs.installHintKey(id, 'linux'), `${id}: the same text key as Linux`);
  }
});

test('#196 no install offered for these tools on Linux is a sudo or /usr command', () => {
  for (const id of DOWNLOADED) {
    const cmd = installs.installCommand(id, 'linux');
    if (cmd) assert.doesNotMatch(cmd, /\bsudo\b|\/usr\//, `${id}: ${cmd}`);
  }
});
