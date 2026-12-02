// @ts-check
// #155 (Security tab phase 2): the parsers of the phase-2 tools (security-parsers.js) on recorded outputs in each
// tool's own JSON format (./security-recorded-155.js), into the same raw finding as phase 1 ({ tool, kind, severity,
// title, package, version, ids, rule, file, line, fixedIn... }):
// - parseSemgrep(report, root?): `semgrep --json` → code findings (ERROR high, WARNING medium, INFO low), the file
//   relative to the scanned folder with forward slashes;
// - parseTrivy(report, root?): `trivy fs --format json` → a dependency finding per vulnerability (package, installed
//   version, CVE, fixed version, CVSS) and a code finding per misconfiguration (its check id as rule, file, line);
// - parseZizmor(report): `zizmor --format json` → code findings on the workflow file (the location's row is 0-based);
// - parseActionlint(list): `actionlint -format '{{json .}}'` → code findings (the check `kind` as rule);
// - parseElectronegativity(report): Electronegativity's JSON → code findings (the check id as rule).
// An empty or missing report is no finding.
const test = require('node:test');
const assert = require('node:assert/strict');
const parsers = require('../../domains/security/security-parsers');
const { ACTIONLINT, ELECTRONEGATIVITY, SEMGREP, TRIVY, ZIZMOR } = require('./security-recorded-155');

// the fields of a raw finding a test compares
const pick = (f, keys) => Object.fromEntries(keys.map((k) => [k, f[k]]));
const CODE = ['tool', 'kind', 'severity', 'rule', 'file', 'line'];

// ---- Semgrep ----------------------------------------------------------------------------------

test('#155 Semgrep: a code finding per result, ERROR high / WARNING medium / INFO low, the rule, file and line', () => {
  const raws = parsers.parseSemgrep(SEMGREP, 'C:\\work\\demo');
  assert.equal(raws.length, 3);
  assert.deepEqual(pick(raws[0], CODE), { tool: 'semgrep', kind: 'code', severity: 'high', rule: 'python.lang.security.audit.formatted-sql-query.formatted-sql-query', file: 'src/db.py', line: 42 });
  assert.equal(raws[0].title, 'Detected possible formatted SQL query. Use parameterized queries instead.');
  assert.deepEqual(pick(raws[1], ['severity', 'file', 'line']), { severity: 'medium', file: 'web/log.js', line: 7 }, 'an absolute path is relative to the scanned folder, with forward slashes');
  assert.equal(raws[2].severity, 'low');
});

test('#155 Semgrep: an empty or missing report is no finding', () => {
  assert.deepEqual(parsers.parseSemgrep({ results: [], errors: [] }), []);
  assert.deepEqual(parsers.parseSemgrep(null), []);
});

// ---- Trivy ------------------------------------------------------------------------------------

test('#155 Trivy: a vulnerability is a dependency finding with its package, installed version, CVE, fixed version and CVSS', () => {
  const deps = parsers.parseTrivy(TRIVY).filter((f) => f.kind === 'dependency');
  assert.equal(deps.length, 1);
  const [qs] = deps;
  assert.deepEqual(
    pick(qs, ['tool', 'kind', 'severity', 'cvss', 'package', 'version', 'fixedIn', 'file']),
    { tool: 'trivy', kind: 'dependency', severity: 'high', cvss: 7.5, package: 'qs', version: '6.5.2', fixedIn: '6.5.3', file: 'package-lock.json' },
  );
  assert.ok(qs.ids.includes('CVE-2022-24999'), String(qs.ids));
  assert.equal(qs.title, 'express: "qs" prototype poisoning causes the hang of the node process');
});

test('#155 Trivy: a misconfiguration is a code finding on its file and line, its check id as rule', () => {
  const misconf = parsers.parseTrivy(TRIVY).filter((f) => f.kind === 'code');
  assert.equal(misconf.length, 1);
  assert.deepEqual(pick(misconf[0], CODE), { tool: 'trivy', kind: 'code', severity: 'high', rule: 'DS002', file: 'Dockerfile', line: 1 });
  assert.equal(misconf[0].title, 'Image user should not be \'root\'');
});

test('#155 Trivy: no results, an empty or a missing report is no finding', () => {
  assert.deepEqual(parsers.parseTrivy({ SchemaVersion: 2, ArtifactName: '.', Results: [] }), []);
  assert.deepEqual(parsers.parseTrivy({ SchemaVersion: 2, ArtifactName: '.' }), []);
  assert.deepEqual(parsers.parseTrivy(null), []);
});

// ---- zizmor -----------------------------------------------------------------------------------

test('#155 zizmor: a code finding per finding on its workflow file, the line 1-based, the audit as rule', () => {
  const raws = parsers.parseZizmor(ZIZMOR);
  assert.equal(raws.length, 2);
  assert.deepEqual(pick(raws[0], CODE), { tool: 'zizmor', kind: 'code', severity: 'high', rule: 'template-injection', file: '.github/workflows/ci.yml', line: 20 });
  assert.deepEqual(pick(raws[1], ['severity', 'rule', 'file', 'line']), { severity: 'medium', rule: 'artipacked', file: '.github/workflows/release.yml', line: 10 });
  assert.deepEqual(parsers.parseZizmor([]), []);
  assert.deepEqual(parsers.parseZizmor(null), []);
});

// ---- actionlint -------------------------------------------------------------------------------

test('#155 actionlint: a code finding per error, its kind as rule, the message as title', () => {
  const raws = parsers.parseActionlint(ACTIONLINT);
  assert.equal(raws.length, 2);
  assert.deepEqual(pick(raws[0], ['tool', 'kind', 'rule', 'file', 'line']), { tool: 'actionlint', kind: 'code', rule: 'expression', file: '.github/workflows/ci.yml', line: 24 });
  assert.match(raws[0].title, /potentially untrusted/);
  assert.deepEqual(pick(raws[1], ['rule', 'line']), { rule: 'shellcheck', line: 30 });
  assert.deepEqual(parsers.parseActionlint([]), []);
  assert.deepEqual(parsers.parseActionlint(null), []);
});

// ---- Electronegativity ------------------------------------------------------------------------

test('#155 Electronegativity: a code finding per issue, its check id as rule, its severity, file and line', () => {
  const raws = parsers.parseElectronegativity(ELECTRONEGATIVITY);
  assert.equal(raws.length, 2);
  assert.deepEqual(pick(raws[0], CODE), { tool: 'electronegativity', kind: 'code', severity: 'high', rule: 'NODE_INTEGRATION_JS_CHECK', file: 'src/main.js', line: 12 });
  assert.equal(raws[0].title, 'Disable nodeIntegration for untrusted origins');
  assert.deepEqual(pick(raws[1], ['severity', 'rule', 'file', 'line']), { severity: 'medium', rule: 'CONTEXT_ISOLATION_JS_CHECK', file: 'src/preload.js', line: 3 });
  assert.deepEqual(parsers.parseElectronegativity([]), []);
  assert.deepEqual(parsers.parseElectronegativity(null), []);
});
