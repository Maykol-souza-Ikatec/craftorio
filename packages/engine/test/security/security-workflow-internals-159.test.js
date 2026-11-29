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

// a fake gitleaks (a node script first given as the binary): logs its arguments, reports `found` (each File as
// gitleaks prints it: absolute, under the folder it scanned) to --report-path and exits with --exit-code
function fakeGitleaks(t, found) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'scanfolder-159-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'project');
  fs.mkdirSync(path.join(project, 'config'), { recursive: true });
  fs.writeFileSync(path.join(project, 'config', 'payments.js'), 'module.exports = { key: process.env.KEY };\n');
  const log = path.join(dir, 'args.json');
  const bin = path.join(dir, 'gitleaks');
  const body = (settings) => {
    const fs = require('fs');
    const path = require('path');
    const args = process.argv.slice(2);
    fs.writeFileSync(settings.log, JSON.stringify({ args, cwd: process.cwd() }));
    const value = (name) => (args.find((a) => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
    const report = settings.found.map((f) => ({ RuleID: f.rule, File: path.resolve(process.cwd(), f.file), StartLine: f.line, Commit: '' }));
    fs.writeFileSync(value('report-path'), JSON.stringify(report));
    process.exit(report.length ? Number(value('exit-code')) : 0);
  };
  fs.writeFileSync(bin, `#!/usr/bin/env node\n(${body.toString()})(${JSON.stringify({ log, found })});\n`, { mode: 0o755 });
  return { bin, project, call: () => JSON.parse(fs.readFileSync(log, 'utf8')) };
}

test('#159 scanFolder: gitleaks dir on the target file, redacted, the finding\'s file made relative to the folder', { skip: process.platform === 'win32' && 'a shebang script as the binary' }, async (t) => {
  const { scanFolder } = require('../../engine/secret-scan');
  const fake = fakeGitleaks(t, [{ rule: 'stripe-access-token', file: 'config/payments.js', line: 3 }]);
  const out = await scanFolder({ dir: fake.project, file: fake.bin, target: 'config/payments.js' });
  assert.equal(out.status, 'fail', out.message);
  assert.deepEqual(out.findings.map((f) => [f.rule, f.file, f.line]), [['stripe-access-token', 'config/payments.js', 3]]);
  const { args } = fake.call();
  assert.equal(args[0], 'dir', 'the files as they are, not the history');
  assert.equal(args.includes('--redact'), true);
  assert.equal(args.some((a) => a.startsWith('--log-opts')), false);
  assert.equal(args.at(-1), 'config/payments.js');
});

test('#159 scanFolder: no target scans the whole checkout, an empty report passes', { skip: process.platform === 'win32' && 'a shebang script as the binary' }, async (t) => {
  const { scanFolder } = require('../../engine/secret-scan');
  const fake = fakeGitleaks(t, []);
  const out = await scanFolder({ dir: fake.project, file: fake.bin });
  assert.equal(out.status, 'pass', out.message);
  assert.deepEqual(out.findings, []);
  assert.equal(fake.call().args.at(-1), '.');
});

test('#159 stillReported: a Dependabot-only dependency is matched by the scanners\' raws through its public ids', () => {
  const inputs = { tool: 'platform-alerts', kind: 'dependency', package: 'lodash', ids: ['GHSA-35jh-r3h4-6jhm'] };
  const raws = [dep('lodash', '4.17.20', ['GHSA-35jh-r3h4-6jhm', 'CVE-2021-23337'], { tool: 'npm-audit' }), dep('lodash', '4.17.20', ['GHSA-other'], { tool: 'osv-scanner' })];
  assert.deepEqual(stillReported(inputs, raws), [raws[0]]);
  assert.deepEqual(stillReported(inputs, []), []);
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

test('#159 securityRerun: a Dependabot-only dependency no scanner saw before the fix is still reported, not new', async () => {
  const inputs = { tool: 'platform-alerts', kind: 'dependency', package: 'lodash', ids: ['GHSA-35jh-r3h4-6jhm'] };
  const baseline = { 'npm-audit': [], 'osv-scanner': [] };
  const reported = { 'npm-audit': { raws: [dep('lodash', '4.17.20', ['GHSA-35jh-r3h4-6jhm'])] }, 'osv-scanner': { raws: [] } };
  const still = fakeRun(inputs, reported, { baseline });
  const out = await still.securityRerun({ id: 'final_check', baseline: 'confirm_finding' }, { visits: 1 });
  assert.deepEqual(still.calls[0].tools, ['npm-audit', 'osv-scanner'], 'the platform is not run again, the scanners are');
  assert.equal(out.status, 'fail');
  assert.deepEqual([out.still.length, out.new.length, out.message_key], [1, 0, 'engine.security_rerun_still']);
  const gone = await fakeRun(inputs, { 'npm-audit': { raws: [] }, 'osv-scanner': { raws: [] } }, { baseline }).securityRerun({ id: 'final_check', baseline: 'confirm_finding' }, { visits: 1 });
  assert.equal(gone.status, 'pass', 'a dependency is proven by the scanners, never left unproven');
});
