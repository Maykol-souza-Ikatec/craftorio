// @ts-check
// #155 review: Semgrep and zizmor install like lizard (#202: pipx, else pip, else the platform's Python first);
// the parsers' paths (zizmor's './', a SARIF 'file:///C:/' URI) and Trivy's ids (only the advisory's own GHSA link).
const test = require('node:test');
const assert = require('node:assert/strict');
const installs = require('../../domains/machine/install-commands');
const parsers = require('../../domains/security/security-parsers');

test('#155 Semgrep and zizmor without pipx: pip with a Python, else the platform\'s Python first', () => {
  for (const name of ['semgrep', 'zizmor']) {
    assert.equal(installs.installCommand(name, 'linux', { python: false, pipx: true }), `pipx install ${name}`);
    assert.match(installs.installCommand(name, 'linux', { python: 'python3', pipx: false }), new RegExp(`^python3 -m pip install --user ${name}`));
    assert.match(installs.installCommand(name, 'win32', { python: false, pipx: false }), /^winget install -e --id Python\.Python\.3\.12/);
    assert.match(installs.installCommand(name, 'win32', { python: 'python', pipx: false }), new RegExp(`^python -m pip install --user ${name}`));
    assert.equal(installs.installCommand(name, 'darwin', { brew: true, python: false, pipx: false }), `brew install ${name}`);
  }
});

test('#155 every Semgrep and zizmor command is in the terminals\' allow list', () => {
  for (const platform of ['win32', 'darwin', 'linux']) {
    const all = installs.pipInstallCommands(platform);
    for (const name of ['semgrep', 'zizmor', 'lizard']) {
      for (const facts of [{ python: false, pipx: true }, { python: 'python', pipx: false }, { python: false, pipx: false }]) {
        const cmd = installs.installCommand(name, platform, { brew: false, ...facts });
        if (cmd) assert.ok(all.includes(cmd), `${platform} ${name}: ${cmd}`);
      }
    }
  }
});

test('#155 zizmor\'s "./" prefix is dropped from the file', () => {
  const [f] = parsers.parseZizmor([{ ident: 'excessive-permissions', desc: 'x', determinations: { severity: 'High' }, locations: [{ symbolic: { kind: 'Primary', key: { Local: { given_path: './.github/workflows/ci.yml' } } }, concrete: { location: { start_point: { row: 2 } } } }] }]);
  assert.equal(f.file, '.github/workflows/ci.yml');
  assert.equal(f.line, 3);
});

test('#155 a SARIF file:///C:/ URI is relative to the project\'s folder; the SARIF level is the severity', () => {
  const report = { runs: [{ results: [{ ruleId: 'NODE_INTEGRATION', level: 'error', message: { text: 'nodeIntegration' }, locations: [{ physicalLocation: { artifactLocation: { uri: 'file:///C:/proj/src/main.js' }, region: { startLine: 7 } } }] }] }] };
  const [f] = parsers.parseElectronegativity(report, 'C:\\proj');
  assert.equal(f.file, 'src/main.js');
  assert.equal(f.severity, 'high');
});

test('#155 Trivy takes the advisory\'s own GHSA link, never another id a reference cites', () => {
  const report = { Results: [{ Target: 'package-lock.json', Type: 'npm', Vulnerabilities: [{
    VulnerabilityID: 'CVE-2024-0002', PkgName: 'x', InstalledVersion: '1.0.0', Severity: 'HIGH',
    References: ['https://github.com/advisories/GHSA-2222-3333-4444', 'https://nvd.nist.gov/vuln/detail/CVE-2024-0001'],
  }] }] };
  const [f] = parsers.parseTrivy(report, '');
  assert.deepEqual(f.ids, ['CVE-2024-0002', 'GHSA-2222-3333-4444']);
});
