// #170: a package of findings (security-packages.js) as ONE issue (security-issue.js) and ONE run of
// workflows/security.yaml. Acceptance tests written before the code.
// Assumed contract (existing modules, extended):
// - security-issue.js issueOf(findings) with the findings of a whole package (several dependency packages, or
//   several code findings): its text lists every finding AND the fix of each (one line per package / place), not
//   only the first finding's fix.
// - security-workflow.js runInputsOf(findings of a package): a dependencies package carries every package and its
//   fixed version (`package` space-separated, `fixed_version` as `<package>@<version>`), every advisory id
//   (advisoryIdsOf) and every finding id; a code package carries every file in `file` and every rule in `rule`
//   (space-separated, unique, like `package`); stillReported(inputs, raws) then matches a code raw of any of them.
// - workflows/security.yaml: no "Fix all without a major upgrade" left; the dependency branch upgrades every
//   package of ONE issue (its "each package" note no longer needs several issues); the code branch fixes every
//   finding of the package; the `file` / `rule` inputs say they may carry several.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const issues = require('../../domains/security/security-issue');
const { runInputsOf, advisoryIdsOf, stillReported } = require('../../domains/security/security-workflow');

const YAML_FILE = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'security.yaml');
const readYaml = () => fs.readFileSync(YAML_FILE, 'utf8');
const stepOf = (doc, id) => (doc.steps || []).find((s) => s.id === id);

let seq = 0;
const nextId = () => (++seq).toString(16).padStart(16, '0');
const dep = (pkg, version, fixedIn, ids, extra = {}) => ({
  id: nextId(), kind: 'dependency', severity: 'high', title: `${pkg} vulnerability`, package: pkg, version, fixedIn, major: false, ecosystem: 'npm',
  ids, rule: '', file: 'package-lock.json', line: 0, path: [pkg], urls: [], tools: ['npm-audit'], state: 'new', group: `upgrade:${pkg}@${fixedIn}`, ...extra,
});
const code = (rule, file, line) => ({
  id: nextId(), kind: 'code', severity: 'medium', title: `${rule} finding`, package: '', version: '', fixedIn: null, major: null, ecosystem: '',
  ids: [], rule, file, line, path: [], urls: [], tools: ['semgrep'], state: 'new', group: `code:${rule}:${file}:${line}`,
});

const npmPackage = () => [
  dep('axios', '0.21.1', '0.21.2', ['CVE-2021-3749', 'GHSA-cph5-m8f7-6c5x']),
  dep('lodash', '4.17.20', '4.17.21', ['CVE-2021-23337', 'GHSA-35jh-r3h4-6jhm']),
  dep('lodash', '4.17.20', '4.17.21', ['CVE-2020-28500', 'GHSA-29mw-wpgm-hmr9']),
  dep('minimist', '1.2.5', '1.2.6', ['CVE-2021-44906', 'GHSA-xvch-5gv4-984h']),
];
const codePackage = () => [code('js/sql-injection', 'src/api/users.js', 12), code('js/sql-injection', 'src/api/orders.js', 30), code('js/xss', 'src/api/auth.js', 7)];
const sectionOf = (text, title) => (String(text).split(`## ${title}`)[1] || '').split('\n## ')[0];

test('#170 the issue of a dependencies package lists every finding and the fix of every package', () => {
  const list = npmPackage();
  const { text } = issues.issueOf(list);
  for (const id of ['CVE-2021-3749', 'CVE-2021-23337', 'CVE-2020-28500', 'CVE-2021-44906']) assert.match(text, new RegExp(id), `${id} listed`);
  const fix = sectionOf(text, 'Suggested fix');
  assert.ok(fix, 'a Suggested fix section');
  for (const [pkg, version] of [['axios', '0.21.2'], ['lodash', '4.17.21'], ['minimist', '1.2.6']]) {
    assert.match(fix, new RegExp(`${pkg}[^\\n]*${version.replace(/\./g, '\\.')}`), `the fix of ${pkg}`);
  }
});

test('#170 the issue of a code package lists every finding and where each one is fixed', () => {
  const list = codePackage();
  const { text } = issues.issueOf(list);
  const fix = sectionOf(text, 'Suggested fix');
  for (const place of ['src/api/users.js:12', 'src/api/orders.js:30', 'src/api/auth.js:7']) {
    assert.match(sectionOf(text, 'Context'), new RegExp(place.replace(/\./g, '\\.')), `${place} listed`);
    assert.match(fix, new RegExp(place.replace(/\./g, '\\.')), `the fix at ${place}`);
  }
});

test('#170 the run inputs of a dependencies package carry every package, fixed version, advisory and finding', () => {
  const list = npmPackage();
  const inputs = runInputsOf(list);
  assert.equal(inputs.kind, 'dependency');
  assert.deepEqual(inputs.package.split(/\s+/).sort(), ['axios', 'lodash', 'minimist']);
  assert.deepEqual(inputs.fixed_version.split(/\s+/).sort(), ['axios@0.21.2', 'lodash@4.17.21', 'minimist@1.2.6']);
  assert.deepEqual([...inputs.findings].sort(), list.map((f) => f.id).sort());
  assert.equal(advisoryIdsOf(list).length, 8);
});

test('#170 the run inputs of a code package carry every file and every rule', () => {
  const list = codePackage();
  const inputs = runInputsOf(list);
  assert.equal(inputs.kind, 'code');
  assert.deepEqual(String(inputs.file).split(/\s+/).filter(Boolean).sort(), ['src/api/auth.js', 'src/api/orders.js', 'src/api/users.js']);
  assert.deepEqual(String(inputs.rule).split(/\s+/).filter(Boolean).sort(), ['js/sql-injection', 'js/xss']);
  assert.deepEqual([...inputs.findings].sort(), list.map((f) => f.id).sort());
});

test('#170 the final check of a code package still sees a finding of any of its files', () => {
  const inputs = runInputsOf(codePackage());
  const raws = [
    { kind: 'code', rule: 'js/xss', file: 'src/api/auth.js', line: 7 },
    { kind: 'code', rule: 'js/sql-injection', file: 'src/api/orders.js', line: 30 },
    { kind: 'code', rule: 'js/other', file: 'lib/else.js', line: 1 },
  ];
  assert.deepEqual(stillReported(inputs, raws).map((r) => r.file).sort(), ['src/api/auth.js', 'src/api/orders.js']);
});

test('#170 workflows/security.yaml no longer names "Fix all without a major upgrade"', () => {
  assert.equal(/Fix all without a major upgrade/i.test(readYaml()), false);
});

test('#170 workflows/security.yaml: the inputs carry a package (several packages, advisories, findings, files)', () => {
  const doc = yaml.load(readYaml());
  const inputs = doc.inputs;
  for (const name of ['findings', 'ids']) assert.equal(inputs[name]?.type, 'array', `${name} is a list`);
  for (const name of ['package', 'fixed_version', 'file', 'rule']) {
    assert.match(String(inputs[name]?.description || ''), /several|each|one or more|space-separated/i, `${name} says it may carry several`);
  }
});

test('#170 workflows/security.yaml: the dependency branch upgrades every package of one issue', () => {
  const prompt = String(stepOf(yaml.load(readYaml()), 'fix_dependency')?.prompt || '');
  assert.ok(prompt, 'the fix_dependency step');
  assert.match(prompt, /each package/i);
  assert.equal(/inputs\.issues\s*\|\s*length\s*>\s*1/.test(prompt), false, 'one issue with several packages is still "each package"');
});

test('#170 workflows/security.yaml: the code branch fixes every finding of the package', () => {
  const prompt = String(stepOf(yaml.load(readYaml()), 'fix_code')?.prompt || '');
  assert.ok(prompt, 'the fix_code step');
  assert.match(prompt, /inputs\.findings/);
  assert.match(prompt, /each|every/i);
});
