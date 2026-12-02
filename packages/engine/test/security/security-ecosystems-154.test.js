// #154: the Security tab on projects that are not JavaScript. The tools are picked from the project's files:
// a Python, Go, Rust, Java or PHP project gets OSV-Scanner from its lock file (at the top or a few folders
// down, never inside dependencies), gitleaks from its git repository, and no npm audit; a manifest OSV-Scanner
// cannot resolve (a pyproject.toml alone) suggests nothing. An OSV-Scanner report of PyPI, Go, crates.io and
// Maven packages (the tool's format, written here from its documented shape: no real scan) becomes findings
// with the advisory's own ids (PYSEC-, GO-, RUSTSEC-, not only CVE and GHSA), the fixed version of that
// ecosystem (never a GIT range's commit), the lock file that names the package and no made-up dependency path;
// Dependabot's alert of the same package under another spelling is the same finding; the issue names the
// upgrade and the file, not package.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const findings = require('../../domains/security/security-findings');
const issues = require('../../domains/security/security-issue');
const parsers = require('../../domains/security/security-parsers');
const tools = require('../../domains/security/security-tools');

function project(t, files) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'security-eco-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 3 }));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true });
    fs.writeFileSync(path.join(folder, rel), text);
  }
  return { folder, repo: 'https://github.com/acme/service' };
}
const applies = (p) => Object.fromEntries(tools.toolsFor(tools.detect(p)).filter((t) => t.applies && !t.soon).map((t) => [t.id, t.suggestedBy]));

test('a Python, a Go, a Rust, a Java and a PHP project: OSV-Scanner from the lock file, gitleaks from git, no npm audit', (t) => {
  const cases = { 'requirements.txt': 'flask==2.0.1\n', 'go.mod': 'module acme/service\n', 'Cargo.lock': '# lock\n', 'pom.xml': '<project/>\n', 'composer.lock': '{}\n', 'poetry.lock': '# lock\n', 'Gemfile.lock': 'GEM\n' };
  for (const [lock, text] of Object.entries(cases)) {
    const p = project(t, { [lock]: text, '.git/HEAD': 'ref: refs/heads/main\n' });
    assert.deepEqual(applies(p), { 'osv-scanner': lock, gitleaks: 'git', 'platform-alerts': 'github.com/acme/service' }, lock);
  }
});

test('a lock file a few folders down is found; one inside dependencies or too deep is not', (t) => {
  const p = project(t, { 'services/api/go.mod': 'module api\n', 'vendor/lib/go.mod': 'module lib\n', 'node_modules/x/package-lock.json': '{}', 'a/b/c/d/Cargo.lock': '' });
  assert.deepEqual(tools.detect(p).lockfiles, ['services/api/go.mod']);
  assert.equal(applies(p)['osv-scanner'], 'services/api/go.mod');
});

test('a manifest OSV-Scanner cannot resolve suggests no dependency tool; the code still suggests Semgrep (#155: it runs)', (t) => {
  const p = project(t, { 'pyproject.toml': '[project]\nname = "x"\n', 'main.rs': 'fn main() {}\n' });
  assert.deepEqual(applies(p), { 'platform-alerts': 'github.com/acme/service', semgrep: 'main.rs' });
  assert.equal(tools.toolsFor(tools.detect(p)).find((x) => x.id === 'semgrep').suggestedBy, 'main.rs');
});

// one advisory in OSV's shape
const vuln = (id, aliases, summary, affected, severity) => ({ id, aliases, summary, affected, ...(severity ? { database_specific: { severity } } : {}) });
const semver = (name, ecosystem, fixed) => ({ package: { name, ecosystem }, ranges: [{ type: ecosystem === 'Go' ? 'SEMVER' : 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed }] }] });
const ROOT = '/work/service';
const REPORT = {
  results: [
    {
      source: { path: `${ROOT}/requirements.txt`, type: 'lockfile' },
      packages: [{
        package: { name: 'flask-cors', version: '3.0.8', ecosystem: 'PyPI' },
        vulnerabilities: [vuln('PYSEC-2020-43', ['CVE-2020-25032', 'GHSA-xc3p-ff3m-f46v'], 'Flask-CORS allows relative path traversal', [semver('flask-cors', 'PyPI', '3.0.9')])],
        groups: [{ ids: ['PYSEC-2020-43'], aliases: ['CVE-2020-25032', 'GHSA-xc3p-ff3m-f46v', 'PYSEC-2020-43'], max_severity: '7.5' }],
      }],
    },
    {
      source: { path: `${ROOT}/services/api/go.mod`, type: 'lockfile' },
      packages: [{
        package: { name: 'golang.org/x/text', version: '0.3.7', ecosystem: 'Go' },
        vulnerabilities: [vuln('GO-2022-1059', ['CVE-2022-32149', 'GHSA-69ch-w2m2-3vjp'], 'Denial of service via crafted Accept-Language header', [semver('golang.org/x/text', 'Go', '0.3.8')])],
        groups: [{ ids: ['GO-2022-1059'], aliases: ['CVE-2022-32149', 'GHSA-69ch-w2m2-3vjp', 'GO-2022-1059'], max_severity: '7.5' }],
      }],
    },
    {
      source: { path: `${ROOT}/Cargo.lock`, type: 'lockfile' },
      packages: [{
        package: { name: 'time', version: '0.1.45', ecosystem: 'crates.io' },
        // no CVSS group, no GHSA severity, and a GIT range beside the versions
        vulnerabilities: [vuln('RUSTSEC-2020-0071', [], 'Potential segfault in the time crate', [{ package: { name: 'time', ecosystem: 'crates.io' }, ranges: [{ type: 'GIT', events: [{ introduced: '0' }, { fixed: '0d5f2a6c1e8e0a1c1d2b3c4d5e6f7a8b9c0d1e2f' }] }, { type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '0.2.23' }] }] }])],
        groups: [{ ids: ['RUSTSEC-2020-0071'] }],
      }],
    },
    {
      source: { path: `${ROOT}/pom.xml`, type: 'lockfile' },
      packages: [{
        package: { name: 'com.fasterxml.jackson.core:jackson-databind', version: '2.9.10', ecosystem: 'Maven' },
        vulnerabilities: [vuln('GHSA-57j2-w4cx-62h2', ['CVE-2020-36518'], 'Deeply nested json in jackson-databind', [semver('com.fasterxml.jackson.core:jackson-databind', 'Maven', '2.12.6.1'), semver('com.fasterxml.jackson.core:jackson-databind', 'Maven', '2.13.2.1')], 'HIGH')],
        groups: [{ ids: ['GHSA-57j2-w4cx-62h2'], aliases: ['CVE-2020-36518', 'GHSA-57j2-w4cx-62h2'], max_severity: '7.5' }],
      }],
    },
  ],
};
const byPackage = (list, name) => list.find((f) => f.package === name);
const pick = (f, keys) => Object.fromEntries(keys.map((k) => [k, f[k]]));

test('an OSV-Scanner report of PyPI, Go, crates.io and Maven packages: ids, severity, fixed version, file, no made-up path', () => {
  const raws = parsers.parseOsv(REPORT, ROOT);
  assert.equal(raws.length, 4);
  assert.deepEqual(pick(byPackage(raws, 'flask-cors'), ['ecosystem', 'version', 'fixedIn', 'major', 'severity', 'cvss', 'file', 'path']),
    { ecosystem: 'PyPI', version: '3.0.8', fixedIn: '3.0.9', major: false, severity: 'high', cvss: 7.5, file: 'requirements.txt', path: [] });
  assert.deepEqual(byPackage(raws, 'flask-cors').ids, ['PYSEC-2020-43', 'CVE-2020-25032', 'GHSA-XC3P-FF3M-F46V']);
  assert.deepEqual(pick(byPackage(raws, 'golang.org/x/text'), ['ecosystem', 'fixedIn', 'file']), { ecosystem: 'Go', fixedIn: '0.3.8', file: 'services/api/go.mod' });
  const time = byPackage(raws, 'time');
  assert.deepEqual(pick(time, ['fixedIn', 'major', 'severity', 'cvss', 'ids']), { fixedIn: '0.2.23', major: true, severity: 'medium', cvss: null, ids: ['RUSTSEC-2020-0071'] }, 'a 0.x minor is a breaking upgrade; the GIT commit is never the fixed version');
  assert.equal(byPackage(raws, 'com.fasterxml.jackson.core:jackson-databind').fixedIn, '2.12.6.1', 'the lowest fixed version above the installed one');
});

// as OSV-Scanner 2.7.1 answered on a requirements.txt (2026-11-29, a real scan): one vulnerability is two entries
// (its PYSEC- and its GHSA- record, only the second with a severity word) in one group, and the file comes twice,
// as written (5.3) and as resolved with its transitive packages (5.3.0)
test('a real report\'s shape: one finding per group of entries, and 5.3 and 5.3.0 are the same installed version', () => {
  const entries = [
    { id: 'PYSEC-2020-96', aliases: ['CVE-2020-1747'], affected: [semver('pyyaml', 'PyPI', '5.3.1')] },
    { id: 'GHSA-6757-jp84-gxfx', aliases: ['CVE-2020-1747'], summary: 'Improper Input Validation in PyYAML', affected: [semver('pyyaml', 'PyPI', '5.3.1')], database_specific: { severity: 'CRITICAL' } },
  ];
  const groups = [{ ids: ['PYSEC-2020-96', 'GHSA-6757-jp84-gxfx'], aliases: ['CVE-2020-1747', 'GHSA-6757-jp84-gxfx', 'PYSEC-2020-96'], max_severity: '9.8' }];
  const source = (type, version) => ({ source: { path: `${ROOT}/requirements.txt`, type }, packages: [{ package: { name: 'pyyaml', version, ecosystem: 'PyPI' }, vulnerabilities: entries, groups }] });
  const raws = parsers.parseOsv({ results: [source('lockfile', '5.3'), source('unknown', '5.3.0')] }, ROOT);
  assert.equal(raws.length, 2, 'one per group and source, not one per entry');
  assert.deepEqual(pick(raws[0], ['severity', 'cvss', 'title', 'fixedIn', 'ids']), { severity: 'critical', cvss: 9.8, title: 'Improper Input Validation in PyYAML', fixedIn: '5.3.1', ids: ['PYSEC-2020-96', 'GHSA-6757-JP84-GXFX', 'CVE-2020-1747'] });
  const state = findings.applyRun(findings.emptyState(), { toolId: 'osv-scanner', raws, runStamp: 'run-1' });
  assert.equal(findings.view(state).findings.length, 1);
});

test('Dependabot\'s alert of the same package under another spelling is the same finding; the next run keeps it', () => {
  const alert = { number: 4, state: 'open', dependency: { package: { ecosystem: 'pip', name: 'Flask_Cors' }, manifest_path: 'requirements.txt' }, security_advisory: { ghsa_id: 'GHSA-xc3p-ff3m-f46v', cve_id: 'CVE-2020-25032', summary: 'Flask-CORS path traversal', severity: 'high' }, security_vulnerability: { first_patched_version: { identifier: '3.0.9' } } };
  const state = findings.emptyState();
  const run = (stamp) => {
    findings.applyRun(state, { toolId: 'osv-scanner', raws: parsers.parseOsv(REPORT, ROOT), runStamp: stamp });
    findings.applyRun(state, { toolId: 'platform-alerts', raws: parsers.parseDependabot([alert]), runStamp: stamp });
  };
  run('run-1');
  run('run-2');
  const { findings: list, counts } = findings.view(state);
  assert.equal(list.length, 4, 'four findings, run twice');
  assert.equal(counts.new, 0);
  assert.deepEqual(byPackage(list, 'flask-cors').tools, ['osv-scanner', 'platform-alerts']);
  assert.equal(byPackage(list, 'time').state, 'known', 'a finding with no CVE or GHSA id is found again by its own id');
});

test('the issue of a Go and of a Rust finding: the upgrade, the advisory\'s id and the file that names the package', () => {
  const state = findings.applyRun(findings.emptyState(), { toolId: 'osv-scanner', raws: parsers.parseOsv(REPORT, ROOT), runStamp: 'run-1' });
  const list = findings.view(state).findings;
  const go = issues.issueOf([byPackage(list, 'golang.org/x/text')]);
  assert.equal(go.title, 'Security: upgrade golang.org/x/text 0.3.7 → 0.3.8 (CVE-2022-32149)');
  assert.match(go.text, /Upgrade `golang\.org\/x\/text` 0\.3\.7 → 0\.3\.8, no major upgrade\./);
  assert.match(go.text, /## Where\n\n- `services\/api\/go\.mod`/);
  assert.ok(!go.text.includes('Dependency path'), 'no path is claimed when the tool gave none');
  assert.deepEqual(go.files, ['services/api/go.mod']);
  const rust = issues.issueOf([byPackage(list, 'time')]);
  assert.equal(rust.title, 'Security: upgrade time 0.1.45 → 0.2.23 (RUSTSEC-2020-0071)');
  assert.match(rust.text, /major upgrade: follow the dependency policy/);
  assert.deepEqual(rust.files, ['Cargo.lock']);
});
