// @ts-check
// #155 (Security tab phase 2): every phase-2 tool installs behind the confirmation on each system: Semgrep, Trivy,
// zizmor, actionlint and Electronegativity each have an install command (install-commands.js installCommand, keyed by
// the tool's CLI as the security:tools channel reads it) or Craftorio's verified download (installDownload) on
// Windows, macOS with Homebrew and Linux; macOS without Homebrew has at least a command, a download or prose.
const test = require('node:test');
const assert = require('node:assert/strict');
const installs = require('../../domains/machine/install-commands');
const tools = require('../../domains/security/security-tools');

const PHASE_2 = ['semgrep', 'trivy', 'zizmor', 'actionlint', 'electronegativity'];
const cliOf = (id) => tools.toolOf(id)?.cli || id;
const installs1 = (id, platform, opts) => !!installs.installCommand(cliOf(id), platform, opts) || installs.installDownload(cliOf(id), platform, opts) === true;

test('#155 each phase-2 tool installs on Windows, macOS (Homebrew) and Linux: a command or the verified download', () => {
  const missing = [];
  for (const id of PHASE_2) {
    for (const [platform, opts] of [['win32', {}], ['darwin', { brew: true }], ['linux', {}]]) {
      if (!installs1(id, platform, opts)) missing.push(`${id}@${platform}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('#155 macOS without Homebrew: each phase-2 tool still has a way to install (a command, the download or prose)', () => {
  const missing = PHASE_2.filter((id) => !installs1(id, 'darwin', { brew: false }) && !installs.installHint(cliOf(id), 'darwin', { brew: false }));
  assert.deepEqual(missing, []);
});
