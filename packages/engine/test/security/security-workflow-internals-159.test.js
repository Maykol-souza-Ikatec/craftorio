// #159 internals of the Security workflow's helpers (security-workflow.js, security-findings.js withoutMajor) and
// of the final check (security-rerun-step.js securityRerun), past the acceptance tests: a dependency matched by
// package + id, the highest fixed version per package, new vulnerabilities against the baseline, the platform's
// code finding left unproven, the groups already planned left out of "Fix all". Pure functions and a fake machine.
const test = require('node:test');
const assert = require('node:assert/strict');
const { newOf, proofToolOf, runInputsOf, seenOf, stillReported } = require('../../domains/security/security-workflow');
const { withoutMajor } = require('../../domains/security/security-findings');
const { methods } = require('../../engine/run/security-rerun-step');

const dep = (pkg, version, ids, extra = {}) => ({ kind: 'dependency', package: pkg, version, ids, ...extra });

test('#159 stillReported: a dependency needs its package and one of the run\'s ids', () => {
  const inputs = { kind: 'dependency', package: 'lodash', ids: ['CVE-1'] };
  const raws = [dep('lodash', '4.17.21', ['CVE-1']), dep('lodash', '4.17.21', ['CVE-9']), dep('minimist', '1.0.0', ['CVE-1'])];
  assert.deepEqual(stillReported(inputs, raws), [raws[0]]);
  assert.deepEqual(stillReported({ ...inputs, ids: 'CVE-9, CVE-2' }, raws), [raws[1]]);
});

test('#159 runInputsOf: the highest fixed version of each package', () => {
  const group = [
    dep('lodash', '4.17.0', ['A'], { id: 'a', fixedIn: '4.17.21', group: 'g1', tools: ['npm-audit'], major: false }),
    dep('lodash', '4.17.0', ['B'], { id: 'b', fixedIn: '4.17.23', group: 'g2', tools: ['npm-audit'], major: false }),
  ];
  const inputs = runInputsOf(group);
  assert.equal(inputs.fixed_version, '4.17.23');
  assert.equal(inputs.group, 'without-major');
});

test('#159 newOf: only the dependency raws none of whose keys the baseline saw', () => {
  const before = seenOf([dep('lodash', '4.17.0', ['A'])]);
  const after = [dep('lodash', '4.17.21', ['A']), dep('axios', '1.0.0', ['NEW'])];
  assert.deepEqual(newOf(after, before), [after[1]]);
  assert.deepEqual(newOf(after, seenOf(after)), []);
});

test('#159 proofToolOf: gitleaks for a platform\'s secret, none for its code finding', () => {
  assert.equal(proofToolOf({ tool: 'npm-audit', kind: 'dependency' }), 'npm-audit');
  assert.equal(proofToolOf({ tool: 'platform-alerts', kind: 'secret' }), 'gitleaks');
  assert.equal(proofToolOf({ tool: 'platform-alerts', kind: 'code' }), '');
});

test('#159 withoutMajor leaves out the groups already planned', () => {
  const list = [
    dep('lodash', '1', ['A'], { state: 'new', fixedIn: '2', major: false, group: 'g1', filed: { stage: 's1' } }),
    dep('lodash', '1', ['B'], { state: 'known', fixedIn: '2', major: false, group: 'g1' }),
    dep('axios', '1', ['C'], { state: 'new', fixedIn: '1.1', major: false, group: 'g2' }),
    dep('react', '1', ['D'], { state: 'new', fixedIn: '2', major: true, group: 'g3' }),
  ];
  assert.deepEqual(withoutMajor(list).map((f) => f.package), ['axios']);
});

test('#159 scanFolder: a target file the fix removed has no secret, gitleaks not even started', async () => {
  const { scanFolder } = require('../../engine/secret-scan');
  const out = await scanFolder({ dir: __dirname, file: 'no-such-gitleaks', target: 'gone-159.env' });
  assert.equal(out.status, 'pass');
  assert.deepEqual(out.findings, []);
});

function fakeRun(inputs, answers, { baseline = null } = {}) {
  const calls = [];
  return {
    calls,
    ctx: { inputs, worktree_dir: '/w', steps: baseline ? { confirm_finding: { output: { seen: baseline } } } : {} },
    machine: { simulated: true, securityRerun: async (opts) => { calls.push(opts); return answers; } },
    ...methods,
  };
}

test('#159 securityRerun: a platform\'s code finding is unproven, never a fail', async () => {
  const run = fakeRun({ tool: 'platform-alerts', kind: 'code', rule: 'js/sql', file: 'a.js' }, { 'npm-audit': { raws: [] }, 'osv-scanner': { raws: [] } });
  const out = await run.securityRerun({ id: 'final_check' }, { visits: 1 });
  assert.equal(out.status, 'unproven');
  assert.deepEqual(run.calls[0].tools, ['npm-audit', 'osv-scanner']);
});

test('#159 securityRerun: a secret runs gitleaks on its file only', async () => {
  const run = fakeRun({ tool: 'gitleaks', kind: 'secret', file: 'config.js' }, { gitleaks: { raws: [] }, 'npm-audit': { raws: [] }, 'osv-scanner': { raws: [] } });
  const out = await run.securityRerun({ id: 'final_check' }, { visits: 1 });
  assert.equal(out.status, 'pass');
  assert.equal(run.calls[0].target, 'config.js');
});

test('#159 securityRerun: a vulnerability the baseline did not see fails the check', async () => {
  const inputs = { tool: 'npm-audit', kind: 'dependency', package: 'lodash', ids: ['A'] };
  const answers = { 'npm-audit': { raws: [dep('axios', '1.0.0', ['NEW'])] }, 'osv-scanner': { raws: [] } };
  const baseline = { 'npm-audit': seenOf([dep('lodash', '4.17.0', ['A'])]), 'osv-scanner': [] };
  const out = await fakeRun(inputs, answers, { baseline }).securityRerun({ id: 'final_check', baseline: 'confirm_finding' }, { visits: 1 });
  assert.equal(out.status, 'fail');
  assert.equal(out.new.length, 1);
  assert.equal(out.message_key, 'engine.security_rerun_new');
  const unrecorded = { 'npm-audit': { raws: answers['npm-audit'].raws, unrecorded: true }, 'osv-scanner': { raws: [], unrecorded: true } };
  const skipped = await fakeRun(inputs, unrecorded, { baseline }).securityRerun({ id: 'final_check', baseline: 'confirm_finding' }, { visits: 1 });
  assert.equal(skipped.status, 'pass');
});
