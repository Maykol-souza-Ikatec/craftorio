// #159: a finding (or the group one upgrade fixes) as the inputs of a run of workflows/security.yaml, the
// findings "Fix all without a major upgrade" takes, and whether the tools run again still report a finding.
// Acceptance tests written before the code: the module is required inside each test.
// Contract: packages/engine/domains/security/security-workflow.js
// - runInputsOf(group): `group` = the view findings (security-findings.js view) one fix closes (same `group`) →
//   { tool, kind, package, fixed_version, rule, file, group, major, findings }: `tool` the leading tool (tools[0]),
//   `kind` dependency | code | secret | malicious (a dependency finding with a MAL- id is malicious), `findings`
//   the group's finding ids, '' for a field the kind has not, `major` a boolean.
// - withoutMajor(findings): the open (new / known) dependency findings with a fixed version that is not a
//   major upgrade; never a secret, a code finding, an accepted or fixed one, nor one with no fixed version.
// - stillReported(inputs, raws): the raw findings (security-parsers.js) of the tools run again that are still
//   the run's finding: a dependency by package and one of its ids, a secret by file (and line), a code finding
//   by rule and file.
const test = require('node:test');
const assert = require('node:assert/strict');
const { demoOutputs } = require('../../domains/security/security-demo');
const store = require('../../domains/security/security-findings');
const parsers = require('../../domains/security/security-parsers');

const sw = () => require('../../domains/security/security-workflow');
const NOW = new Date('2026-11-29T10:00:00Z');

function demoView() {
  const demo = demoOutputs();
  const raws = {
    'npm-audit': parsers.parseNpmAudit(demo.npmAudit, demo.npmLock),
    'osv-scanner': parsers.parseOsv(demo.osv),
    gitleaks: parsers.parseGitleaks(demo.gitleaks),
    'platform-alerts': [...parsers.parseDependabot(demo.alerts.dependabot), ...parsers.parseCodeScanning(demo.alerts.codeScanning), ...parsers.parseSecretScanning(demo.alerts.secretScanning)],
  };
  const state = store.emptyState();
  for (const [toolId, list] of Object.entries(raws)) store.applyRun(state, { toolId, raws: list, runStamp: 'run-1', now: NOW });
  return { state, findings: store.view(state, { now: NOW }).findings };
}
const groupOf = (findings, pick) => {
  const one = findings.find(pick);
  assert.ok(one, 'the demo has this finding');
  return findings.filter((f) => f.group === one.group);
};

test('#159 runInputsOf: the findings one upgrade fixes are one run, with the upgrade\'s data', () => {
  const { findings } = demoView();
  const lodash = groupOf(findings, (f) => f.package === 'lodash');
  assert.equal(lodash.length, 2);
  const inputs = sw().runInputsOf(lodash);
  assert.deepEqual({ ...inputs, findings: [...inputs.findings].sort() }, {
    tool: 'npm-audit', kind: 'dependency', package: 'lodash', fixed_version: '4.17.21', rule: '', file: '',
    group: lodash[0].group, major: false, findings: lodash.map((f) => f.id).sort(),
  });
});

test('#159 runInputsOf: a major upgrade says so', () => {
  const { findings } = demoView();
  const inputs = sw().runInputsOf(groupOf(findings, (f) => f.package === 'cookie'));
  assert.deepEqual([inputs.kind, inputs.package, inputs.fixed_version, inputs.major], ['dependency', 'cookie', '0.7.0', true]);
});

test('#159 runInputsOf: a secret gives its tool and file, never a value', () => {
  const { findings } = demoView();
  const secret = groupOf(findings, (f) => f.kind === 'secret');
  const inputs = sw().runInputsOf(secret);
  assert.equal(inputs.kind, 'secret');
  assert.equal(inputs.file, 'config/payments.js');
  assert.ok(secret[0].tools.includes(inputs.tool));
  assert.equal(inputs.package, '');
});

test('#159 runInputsOf: a code finding gives its rule and file', () => {
  const { findings } = demoView();
  const inputs = sw().runInputsOf(groupOf(findings, (f) => f.kind === 'code'));
  assert.deepEqual([inputs.kind, inputs.rule, inputs.file, inputs.tool], ['code', 'js/path-injection', 'src/files.js', 'platform-alerts']);
});

test('#159 runInputsOf: a dependency finding with a MAL- id is a malicious package', () => {
  const { findings } = demoView();
  const base = findings.find((f) => f.package === 'axios');
  const malicious = { ...base, id: 'aaaaaaaaaaaaaaaa', package: 'evil-pkg', ids: ['MAL-2025-1234'], fixedIn: null, major: null, group: 'finding:aaaaaaaaaaaaaaaa' };
  const inputs = sw().runInputsOf([malicious]);
  assert.deepEqual([inputs.kind, inputs.package], ['malicious', 'evil-pkg']);
});

test('#159 withoutMajor: the open dependency findings whose fix is not a major upgrade', () => {
  const { findings } = demoView();
  const picked = sw().withoutMajor(findings).map((f) => f.package).sort();
  assert.deepEqual(picked, ['axios', 'lodash', 'lodash', 'minimist']);
});

test('#159 withoutMajor: an accepted finding is left out', () => {
  const { state } = demoView();
  const axios = store.view(state, { now: NOW }).findings.find((f) => f.package === 'axios');
  store.acceptRisk(state, axios.id, { reason: 'Not reachable', until: new Date(NOW.getTime() + 30 * 864e5), now: NOW });
  const picked = sw().withoutMajor(store.view(state, { now: NOW }).findings).map((f) => f.package);
  assert.equal(picked.includes('axios'), false);
});

test('#159 stillReported: the tools run again still name the dependency, or no longer do', () => {
  const { findings } = demoView();
  const inputs = sw().runInputsOf(groupOf(findings, (f) => f.package === 'lodash'));
  const demo = demoOutputs();
  const before = parsers.parseNpmAudit(demo.npmAudit, demo.npmLock);
  assert.ok(sw().stillReported(inputs, before).length > 0, 'lodash is still reported');
  const audit = structuredClone(demo.npmAudit);
  delete audit.vulnerabilities.lodash;
  const after = [...parsers.parseNpmAudit(audit, demo.npmLock), ...parsers.parseOsv({ results: [] })];
  assert.deepEqual(sw().stillReported(inputs, after), []);
});

test('#159 stillReported: a secret is matched by its file', () => {
  const { findings } = demoView();
  const inputs = sw().runInputsOf(groupOf(findings, (f) => f.kind === 'secret'));
  const demo = demoOutputs();
  assert.ok(sw().stillReported(inputs, parsers.parseGitleaks(demo.gitleaks)).length > 0);
  assert.deepEqual(sw().stillReported(inputs, parsers.parseGitleaks([])), []);
});
