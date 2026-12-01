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
