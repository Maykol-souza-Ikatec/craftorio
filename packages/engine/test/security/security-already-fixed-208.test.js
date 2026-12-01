// #208 workflows/security.yaml `confirm_finding`: the finding is checked against the current base first; a finding
// the base no longer has (another change already fixed it: its tools ran and no longer report it, status pass) ends
// the run there as already fixed (success), with no fixer, gate, suite or PR. A finding still reported, or one
// nothing could prove gone (error), goes on to its kind's fixer as before. Acceptance tests written before the code,
// on the engine's finishStep with the workflow's own step (as pr-monitor-809.test.js does with the PR fragment).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const transitions = () => require('../../engine/run/transitions');
const YAML_FILE = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'security.yaml');
const workflow = () => yaml.load(fs.readFileSync(YAML_FILE, 'utf8'));
const stepOf = (id) => (workflow().steps || []).find((s) => s.id === id);

const LODASH = { tool: 'npm-audit', kind: 'dependency', major: false, package: 'lodash', fixed_version: '4.17.21', group: 'upgrade:lodash@4.17.21', findings: ['1111111111111111', '2222222222222222'] };
const COOKIE = { tool: 'npm-audit', kind: 'dependency', major: true, package: 'cookie', fixed_version: '0.7.0', group: 'major:cookie@0.7.0', findings: ['6666666666666666'] };
const MALICIOUS = { tool: 'osv-scanner', kind: 'malicious', major: false, package: 'evil-pkg', fixed_version: '', group: 'finding:3333333333333333', findings: ['3333333333333333'] };

const TOOLS = ['npm-audit', 'osv-scanner'];
// what security_rerun answers on the base (security-rerun-step.js's output): the tools ran and reported other findings
const rerun = (status, still = []) => ({
  kind: 'security_rerun', round: 1, status, still, new: [], tools: TOOLS, failed: [], others: 3,
  seen: { 'npm-audit': ['axios@0.21.1', 'minimist@1.2.5'], 'osv-scanner': ['axios@0.21.1'] },
  message: status === 'pass' ? 'npm-audit, osv-scanner no longer report the finding.' : 'The finding is still reported (1 by npm-audit, osv-scanner).',
  message_key: `engine.security_rerun_${status === 'pass' ? 'pass' : 'still'}`, message_params: {},
});
const STILL = [{ kind: 'dependency', package: 'lodash', version: '4.17.20', ids: ['CVE-2021-23337'], rule: '', file: '', line: 0, tool: 'npm-audit' }];

function fakeRun(inputs) {
  const seen = { events: [], agents: 0, gates: 0, actions: [] };
  const run = {
    ...transitions().methods,
    runId: 'run-208',
    wf: workflow(),
    ctx: { inputs: { mode: 'local', base_branch: 'main', ...inputs }, steps: {}, vars: {}, worktree_dir: '' },
    inputs: {},
    probeStats: {},
    abort: new AbortController(),
    machine: { transitionFault: () => {}, simulated: true },
    emitEvent: (type, data) => seen.events.push({ type, ...data }),
    sendToAgent: async () => { seen.agents++; return { text: '' }; },
    requestApproval: async () => { seen.gates++; return { answer: 'stop' }; },
    runAction: async (cmd) => { seen.actions.push(cmd); },
    loopWait: async (s) => s.id,
    notePreexistingFailures: () => {},
    recordEvidence: () => {},
    saveScenarios: () => {},
    logDecisions: () => {},
  };
  return { run, seen };
}

async function afterConfirm(inputs, output) {
  const { run, seen } = fakeRun(inputs);
  const step = stepOf('confirm_finding');
  run.ctx.steps.confirm_finding = { output };
  const next = await run.finishStep(step, { visits: 1, iteration: 0, outputs: [] }, output, { ...run.ctx, output }, Date.now());
  return { next, run, seen };
}

for (const [name, inputs] of [['a dependency upgrade', LODASH], ['a major upgrade', COOKIE], ['a malicious package', MALICIOUS]]) {
  test(`#208 ${name} the base no longer has ends the run at confirm_finding as already fixed (success), no fixer and no gate`, async () => {
    const { next, run, seen } = await afterConfirm(inputs, rerun('pass'));
    assert.equal(next, 'end', JSON.stringify(seen.events.filter((e) => e.type === 'step.transition')));
    assert.equal(['failed', 'cancelled'].includes(run.endStatus?.status), false, `ends well: ${JSON.stringify(run.endStatus)}`);
    assert.deepEqual([seen.agents, seen.gates], [0, 0]);
  });
}

test('#208 the run that ends at confirm_finding says the finding is already fixed', async () => {
  const { run, seen } = await afterConfirm(LODASH, rerun('pass'));
  assert.match(`${run.endStatus?.message || ''} ${JSON.stringify(seen.events)}`, /already fixed/i);
});

test('#208 a finding still reported on the base goes on to its fixer as before', async () => {
  assert.equal((await afterConfirm(LODASH, rerun('fail', STILL))).next, 'fix_dependency');
  assert.equal((await afterConfirm(COOKIE, rerun('fail', STILL))).next, 'try_major');
});

test('#208 a finding nothing could prove gone (the tools could not run) is not taken as already fixed', async () => {
  const error = { ...rerun('error'), seen: {}, failed: TOOLS.map((tool) => ({ tool, error: 'not installed' })), message: 'No scanner could run' };
  assert.equal((await afterConfirm(LODASH, error)).next, 'fix_dependency');
});

// round 2 (review findings 1 and 2): a pass is "already fixed" only for a finding its own tool proves gone, never a secret
const SECRET = { tool: 'gitleaks', kind: 'secret', major: false, package: '', fixed_version: '', rule: 'generic-api-key', file: 'src/config.js', group: 'finding:4444444444444444', findings: ['4444444444444444'] };
const ALERT = { ...LODASH, tool: 'platform-alerts', group: 'upgrade:lodash@4.17.21', findings: ['5555555555555555'] };

test('#208 a secret the base no longer has in its files still goes on to fix_secret (the key must be rotated)', async () => {
  const output = { ...rerun('pass'), tools: ['gitleaks'], seen: { gitleaks: [] }, message: 'gitleaks no longer reports the finding.' };
  const { next, seen } = await afterConfirm(SECRET, output);
  assert.equal(next, 'fix_secret', JSON.stringify(seen.events.filter((e) => e.type === 'step.transition')));
});

test('#208 a finding only the platform alerts reported is not taken as already fixed when the scanners pass', async () => {
  // npm-audit and osv-scanner ran clean, platform-alerts did not run on the base: nothing proves the alert gone
  assert.equal((await afterConfirm(ALERT, rerun('pass'))).next, 'fix_dependency');
  assert.equal((await afterConfirm({ ...ALERT, major: true }, rerun('pass'))).next, 'try_major');
});

test('#208 a finding whose own tool ran and no longer reports it is already fixed, whichever tool it is', async () => {
  const output = { ...rerun('pass'), seen: { ...rerun('pass').seen, 'platform-alerts': ['axios@0.21.1'] } };
  assert.equal((await afterConfirm(ALERT, output)).next, 'end');
});

// securityWorkflow.alreadyFixedOf: the finished run's summary (workflow.js) of a run that ended at confirm_finding
const alreadyFixedOf = (s) => require('../../domains/security/security-workflow').alreadyFixedOf(s);
const summary = (steps, more = {}) => ({ run_id: 'r1', workflow: 'security', status: 'success', mock: false, inputs: { kind: 'dependency' }, steps, ...more });
const PASS = { confirm_finding: { visits: 1, output: { status: 'pass' } } };

test('#208 alreadyFixedOf is true for a Security run that ended well at confirm_finding with a pass', () => {
  assert.equal(alreadyFixedOf(summary(PASS)), true);
  // the real summary (workflow.js) lists every step, the ones that never ran with visits 0
  const unvisited = Object.fromEntries(['fix_dependency', 'try_major', 'major_gate', 'final_check', 'code_review', 'suite', 'pr_open'].map((id) => [id, { visits: 0, output: null }]));
  assert.equal(alreadyFixedOf(summary({ ...PASS, ...unvisited })), true, 'steps that never ran do not count');
});

test('#208 alreadyFixedOf is false for a run that fixed the finding, failed, is another workflow or has no summary', () => {
  assert.equal(alreadyFixedOf(summary({ ...PASS, fix_secret: { visits: 1, output: {} }, final_check: { visits: 1, output: { status: 'pass' } } })), false, 'went on to a fix and the final check');
  assert.equal(alreadyFixedOf(summary({ confirm_finding: { visits: 1, output: { status: 'fail' } }, final_check: { visits: 1, output: { status: 'pass' } } })), false, 'still reported, then fixed');
  assert.equal(alreadyFixedOf(summary(PASS, { status: 'failed' })), false, 'failed run');
  assert.equal(alreadyFixedOf(summary(PASS, { workflow: 'feature' })), false, 'another workflow');
  assert.equal(alreadyFixedOf(summary({ confirm_finding: { visits: 1, output: { status: 'error' } } })), false, 'nothing could prove it gone');
  assert.equal(alreadyFixedOf(null), false);
  assert.equal(alreadyFixedOf({}), false);
});

test('#208 alreadyFixedOf is false for a run whose owner accepted the risk at major_gate (nothing was fixed)', () => {
  // confirm_finding passed on the scanners, but the finding's own tool (platform-alerts) did not run: the run went
  // to try_major, the owner accepted the risk, the run ended well without final_check
  const steps = { ...PASS, try_major: { visits: 1, output: {} }, major_tests: { visits: 1, output: {} }, major_gate: { visits: 1, output: { choice: 'accept_risk', feedback: 'later' } } };
  assert.equal(alreadyFixedOf(summary(steps, { inputs: { kind: 'dependency', major: true, tool: 'platform-alerts' } })), false);
});
