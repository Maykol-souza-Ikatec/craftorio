// #159 workflows/security.yaml, the final check's other outcomes, whole mock runs (review's follow-ups): a code
// finding of the platform's alerts (nothing on the checkout proves it) goes straight to unproven_gate, where
// "Go on" leads to the review and "Stop" ends the run as failed; and a vulnerability the upgrade brought (one
// confirm_finding, the baseline, did not see) sends the run back to the developer, then the next check passes.
// The cheaper checks of the same logic are in ../security/security-workflow-internals-159.test.js.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const { demoOutputs } = require('../../../domains/security/security-demo');
const { runSecurity } = require('../../helpers/security-run');

const LIMIT = { timeout: 180000 };
const LODASH = { tool: 'npm-audit', kind: 'dependency', major: false, package: 'lodash', fixed_version: '4.17.21', group: 'upgrade:lodash@4.17.21', findings: ['1111111111111111', '2222222222222222'] };
const PLATFORM_CODE = { tool: 'platform-alerts', kind: 'code', major: false, package: '', fixed_version: '', rule: 'js/path-injection', file: 'src/files.js', group: 'finding:4444444444444444', findings: ['4444444444444444'] };

// the demo's recorded outputs without the named packages, in npm audit and OSV-Scanner
function without(...names) {
  const demo = structuredClone(demoOutputs());
  for (const n of names) delete demo.npmAudit.vulnerabilities[n];
  demo.osv.results = demo.osv.results.map((r) => ({ ...r, packages: r.packages.filter((p) => !names.includes(p.package.name)) }));
  demo.alerts.dependabot = demo.alerts.dependabot.filter((a) => !names.includes(a.dependency.package.name));
  return demo;
}

test.describe('#159 security run, final check outcomes', { concurrency: true }, () => {
  test('#159 a platform\'s code finding is unproven: unproven_gate, then "Go on" reaches the review and the run ends', LIMIT, async (t) => {
    const { gates, transitions, visited, finished, stalled } = await runSecurity(t, {
      inputs: PLATFORM_CODE,
      answer: (ev) => (ev.step_id === 'unproven_gate' ? 'go_on' : undefined),
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(transitions.includes('final_check>unproven_gate'), true, transitions.join(', '));
    assert.equal(transitions.includes('final_check>fix_code'), false, 'no return to the fixer for a check that cannot prove it');
    // #166: the dependency check runs before the review
    assert.equal(transitions.includes('unproven_gate>dependency_check') && transitions.includes('dependency_check>code_review'), true, transitions.join(', '));
    assert.equal(gates.filter((g) => g.step_id === 'unproven_gate').length, 1);
    assert.equal(visited.includes('fix_code'), true, visited.join(', '));
    assert.equal(finished?.status, 'success', finished?.error);
  });

  test('#159 a platform\'s code finding stopped at unproven_gate ends as failed, nothing merged', LIMIT, async (t) => {
    const { events, transitions, visited, finished, stalled } = await runSecurity(t, {
      inputs: PLATFORM_CODE,
      // the gate's own "Stop the run as failed" choice (the helper's bare 'stop' cancels the run)
      answer: (ev) => (ev.step_id === 'unproven_gate' ? { choice: 'stop' } : undefined),
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(transitions.includes('final_check>unproven_gate'), true, transitions.join(', '));
    assert.equal(visited.includes('code_review'), false, visited.join(', '));
    assert.equal(finished?.status, 'failed', finished?.error);
    assert.equal(events.some((e) => e.type === 'worktree.merged'), false, 'nothing merged');
  });

  test('#159 a vulnerability the upgrade brought sends the run back to the developer once, then the check passes', LIMIT, async (t) => {
    const { events, transitions, finished, stalled } = await runSecurity(t, {
      inputs: LODASH,
      mockSequences: {
        security_rerun: {
          // before the fix: lodash reported, axios not there yet
          confirm_finding: [without('axios')],
          // first check: lodash gone but axios appeared; second: both gone
          final_check: [without('lodash'), without('lodash', 'axios')],
        },
      },
    });
    assert.equal(stalled, null, stalled?.error);
    const checks = events.filter((e) => e.type === 'step.finished' && e.step_id === 'final_check').map((e) => e.output);
    assert.equal(checks[0]?.status, 'fail', checks[0]?.message);
    assert.deepEqual(checks[0].still, []);
    assert.deepEqual([...new Set(checks[0].new.map((r) => r.package))], ['axios']);
    assert.equal(checks[0].message_key, 'engine.security_rerun_new');
    assert.equal(transitions.filter((x) => x === 'final_check>fix_dependency').length, 1, transitions.join(', '));
    assert.equal(checks.at(-1)?.status, 'pass', checks.at(-1)?.message);
    assert.equal(finished?.status, 'success', finished?.error);
  });
});
