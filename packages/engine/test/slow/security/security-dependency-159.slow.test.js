// #159 workflows/security.yaml, the dependency branch, whole mock runs: lodash's group (two CVEs one upgrade
// fixes) is upgraded by fix_dependency, then final_check (type security_rerun) runs the tools again on their
// recorded outputs (mockSequences.security_rerun.final_check, security-demo.js's shape): while the output still
// has the finding the run goes back to the developer; the run ends once it no longer has it. A malicious package
// takes its own branch. Gates get their first choice. Acceptance tests written before the code. The cheaper
// checks are in ../security-workflow-159.test.js.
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

test.describe('#159 security run, dependency branch', { concurrency: true }, () => {
  test('#159 a finding still reported goes back to the developer once, and the run ends when the tool no longer reports it', LIMIT, async (t) => {
    const { transitions, visited, finished, stalled } = await runSecurity(t, {
      inputs: LODASH,
      mockSequences: { security_rerun: { final_check: [demoOutputs(), withoutLodash()] } },
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(finished?.status, 'success', finished?.error);
    assert.equal(visited.includes('fix_dependency'), true, visited.join(', '));
    assert.equal(transitions.filter((x) => x === 'final_check>fix_dependency').length, 1, transitions.join(', '));
    assert.equal(visited.includes('try_major'), false, 'no major upgrade tried');
    const last = transitions.lastIndexOf('final_check>fix_dependency');
    assert.ok(transitions.slice(last + 1).some((x) => x.startsWith('final_check>') && x !== 'final_check>fix_dependency'), 'the second check goes on');
  });

  test('#159 a finding that stays after the developer\'s returns stops at a human gate, nothing merged', LIMIT, async (t) => {
    const { events, gates, transitions, finished, stalled } = await runSecurity(t, {
      inputs: LODASH,
      mockSequences: { security_rerun: { final_check: [demoOutputs()] } },
      answer: () => 'stop',
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(gates.length, 1, gates.map((g) => g.step_id).join(', '));
    assert.equal(transitions.includes(`final_check>${gates[0].step_id}`), true, transitions.join(', '));
    const back = events.filter((e) => e.type === 'step.transition' && e.from === 'final_check' && e.to === 'fix_dependency').length;
    assert.ok(back >= 1, 'the developer had its returns first');
    assert.notEqual(finished?.status, 'success');
    assert.equal(events.some((e) => e.type === 'worktree.merged'), false, 'nothing merged');
  });

  test('#159 a malicious package takes the removal branch and its final check', LIMIT, async (t) => {
    const { visited, finished, stalled } = await runSecurity(t, {
      inputs: { tool: 'osv-scanner', kind: 'malicious', major: false, package: 'evil-pkg', fixed_version: '', group: 'finding:3333333333333333', findings: ['3333333333333333'] },
      mockSequences: { security_rerun: { final_check: [withoutLodash()] } },
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(finished?.status, 'success', finished?.error);
    assert.deepEqual(['remove_malicious', 'final_check'].filter((id) => !visited.includes(id)), []);
    assert.equal(visited.includes('fix_dependency'), false);
  });
});
