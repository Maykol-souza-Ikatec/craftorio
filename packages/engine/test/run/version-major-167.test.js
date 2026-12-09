// #167 the `version_major` template filter (packages/engine/engine/run/templates.js) and security-parsers' majorOf
// behind it: the major the Security workflow remembers after take_major and compares on each return to the major path.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const { render } = require('../../engine/workflow');
const { isMajorUpgrade, majorOf, parseNpmAudit } = require('../../domains/security/security-parsers');

const major = (v, fallback) => render('{{ v | version_major(f) }}', { v, f: fallback });

test('#167 version_major: the first number, a 0.x version keeps its minor', () => {
  assert.equal(major('5.0.2'), '5');
  assert.equal(major('v6.1.0'), '6');
  assert.equal(major('^4.17.21'), '4');
  assert.equal(major('0.7.0'), '0.7');
  assert.equal(major('0'), '0.0');
});

test('#167 version_major: only an empty value takes the fallback\'s; a value not starting with a version is empty', () => {
  assert.equal(major(undefined, '5.0.1'), '5');
  assert.equal(major('', '0.7.0'), '0.7');
  assert.equal(major('', ''), '');
  assert.equal(major('latest', '5.0.1'), '');
  assert.equal(major('from 5.0.2 to 6.0.0', '5.0.1'), '');
});

test('#167 majorOf is the rule isMajorUpgrade compares by', () => {
  assert.equal(majorOf('v1.2.3-beta'), '1');
  assert.equal(isMajorUpgrade('4.17.20', '5.0.0'), true);
  assert.equal(isMajorUpgrade('0.4.0', '0.7.0'), true);
  assert.equal(isMajorUpgrade('0.4.0', '0.4.2'), false);
  assert.equal(isMajorUpgrade('1.2.0', '1.9.0'), false);
  assert.equal(isMajorUpgrade('', '1.0.0'), null);
  assert.equal(isMajorUpgrade('latest', '1.0.0'), null);
});

test('#167 isMajorUpgrade is unknown (null) for a version that does not start with a number', () => {
  assert.equal(isMajorUpgrade('file:../x', '1.2.3'), null);
  assert.equal(isMajorUpgrade('dev-master', '2.0.0'), null);
  assert.equal(isMajorUpgrade('>=1.2.3', '2.0.0'), null);
  assert.equal(isMajorUpgrade('1.2.0', 'dev-master'), null);
});

test('#167 a finding whose installed version does not start with a number has major null', () => {
  const [finding] = parseNpmAudit({
    advisories: {
      1: { module_name: 'left-pad', severity: 'high', title: 'left-pad bug', patched_versions: '>=1.3.0', github_advisory_id: 'GHSA-aaaa-bbbb-cccc', findings: [{ version: 'file:../left-pad', paths: ['left-pad'] }] },
    },
  });
  assert.equal(finding.package, 'left-pad');
  assert.equal(finding.fixedIn, '1.3.0');
  assert.equal(finding.major, null);
});
