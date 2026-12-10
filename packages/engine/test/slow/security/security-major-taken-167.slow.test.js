// #167 workflows/security.yaml, a whole mock run of the major path after major_gate's take_major: cookie 0.4.0 →
// 0.7.0 needs a major; the owner takes it, the first final check finds the cookie finding gone but a new
// vulnerability (axios, one confirm_finding did not see), so the run goes back to try_major; its tests pass and
// the run goes on to the final check without asking major_gate a second time, then the check passes and the run
// ends. Acceptance tests written before the code. The cheaper checks (another major asks again, the gate's
// message, the return prompts) are in ../security/security-major-taken-167.test.js.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const { demoOutputs } = require('../../../domains/security/security-demo');
const { runSecurity } = require('../../helpers/security-run');

const LIMIT = { timeout: 180000 };
const COOKIE = { tool: 'osv-scanner', kind: 'dependency', major: true, package: 'cookie', fixed_version: '0.7.0', group: 'upgrade:cookie@0.7.0', findings: ['4444444444444444'] };

// the demo's recorded outputs without the named packages, in npm audit and OSV-Scanner
function without(...names) {
  const demo = structuredClone(demoOutputs());
  for (const n of names) delete demo.npmAudit.vulnerabilities[n];
  demo.osv.results = demo.osv.results.map((r) => ({ ...r, packages: r.packages.filter((p) => !names.includes(p.package.name)) }));
  demo.alerts.dependabot = demo.alerts.dependabot.filter((a) => !names.includes(a.dependency.package.name));
  return demo;
}

test('#167 after take_major, a final check with new advisories goes back to try_major and on to the final check without a second major_gate', LIMIT, async (t) => {
  const { events, gates, transitions, finished, stalled } = await runSecurity(t, {
    inputs: COOKIE,
    mockSequences: {
      suite: { major_tests: ['pass'] },
      security_rerun: {
        // before the fix: cookie reported, axios not there yet
        confirm_finding: [without('axios')],
        // first check: cookie gone but axios appeared; second: both gone
        final_check: [without('cookie'), without('cookie', 'axios')],
      },
    },
    answer: (ev) => (ev.step_id === 'major_gate' ? 'take_major' : undefined),
  });
  assert.equal(stalled, null, stalled?.error);
  const checks = events.filter((e) => e.type === 'step.finished' && e.step_id === 'final_check').map((e) => e.output);
  assert.equal(checks[0]?.status, 'fail', checks[0]?.message);
  assert.deepEqual(checks[0].still, []);
  assert.equal(transitions.filter((x) => x === 'final_check>try_major').length, 1, transitions.join(', '));
  assert.equal(gates.filter((g) => g.step_id === 'major_gate').length, 1, `major_gate asked once: ${transitions.join(', ')}`);
  assert.equal(transitions.filter((x) => x === 'major_tests>final_check').length, 1, transitions.join(', '));
  assert.equal(checks.at(-1)?.status, 'pass', checks.at(-1)?.message);
  assert.equal(finished?.status, 'success', finished?.error);
});
