// #208 workflows/security.yaml, whole mock runs: a run whose finding is already fixed on the base never waits for a
// pull request that cannot exist.
// - The base already has the fixed version (confirm_finding's recorded tool outputs no longer report lodash): the run
//   ends at confirm_finding as already fixed (success), with no fixer, gate, suite, PR or monitor.
// - Remote mode, CI not on pull requests: the fix reaches the PR steps on a branch with nothing ahead of the base
//   (the mock agents commit nothing, as when the base got the fix meanwhile): the run ends as "nothing to merge"
//   before pr_open, never in pr_monitor.
// Acceptance tests written before the code. confirm_finding is recorded in each run (a step with no recording reports
// nothing, which would read as "already fixed").
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const { demoOutputs } = require('../../../domains/security/security-demo');
const { runSecurity } = require('../../helpers/security-run');

const LIMIT = { timeout: 180000 };
const LODASH = { tool: 'npm-audit', kind: 'dependency', major: false, package: 'lodash', fixed_version: '4.17.21', group: 'upgrade:lodash@4.17.21', findings: ['1111111111111111', '2222222222222222'] };

function withoutLodash() {
  const demo = structuredClone(demoOutputs());
  delete demo.npmAudit.vulnerabilities.lodash;
  demo.osv.results[0].packages = demo.osv.results[0].packages.filter((p) => p.package.name !== 'lodash');
  demo.alerts.dependabot = demo.alerts.dependabot.filter((a) => a.dependency.package.name !== 'lodash');
  return demo;
}

const WORK = ['fix_dependency', 'try_major', 'final_check', 'code_review', 'suite', 'pr_open', 'ci', 'pr_monitor'];
const saidOf = (events, finished) => `${finished?.message || ''} ${finished?.error || ''} ${JSON.stringify(events.filter((e) => e.type === 'log' || e.type === 'workflow.finished'))}`;

test.describe('#208 security run already fixed on the base', { concurrency: true }, () => {
  test('#208 a finding the base no longer has ends the run at confirm_finding as already fixed, with no fix, gate or PR', LIMIT, async (t) => {
    const { events, transitions, visited, gates, finished, stalled } = await runSecurity(t, {
      inputs: { ...LODASH, mode: 'remote', ci: 'none' },
      mockSequences: { security_rerun: { confirm_finding: [withoutLodash()] } },
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(finished?.status, 'success', finished?.error);
    assert.deepEqual(transitions, ['confirm_finding>end']);
    assert.deepEqual(WORK.filter((id) => visited.includes(id)), [], visited.join(', '));
    assert.equal(gates.length, 0, gates.map((g) => g.step_id).join(', '));
    assert.match(saidOf(events, finished), /already fixed/i);
  });

  test('#208 a branch with nothing ahead of the base ends as nothing to merge and never waits in pr_monitor', LIMIT, async (t) => {
    const { events, visited, finished, stalled } = await runSecurity(t, {
      inputs: { ...LODASH, mode: 'remote', ci: 'none' },
      mockSequences: { security_rerun: { confirm_finding: [demoOutputs()], final_check: [withoutLodash()] } },
      worktrees: true,
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(visited.includes('fix_dependency'), true, visited.join(', '));
    assert.equal(visited.includes('pr_monitor'), false, visited.join(', '));
    assert.equal(visited.includes('pr_open'), false, `no PR asked for a branch equal to the base: ${visited.join(', ')}`);
    assert.notEqual(finished, null, 'the run ended');
    assert.equal(finished?.status, 'success', finished?.error);
    assert.match(saidOf(events, finished), /nothing to merge|already on main|already fixed/i);
  });
});
