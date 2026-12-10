// #159 workflows/security.yaml, the major-upgrade branch, whole mock runs: cookie 0.4.0 → 0.7.0 needs a major
// upgrade, so try_major tries it on its own branch, major_tests (a suite step) runs the tests (recorded failing:
// mockSequences.suite.major_tests), and the run stops at major_gate with the changelog and the failing tests;
// "accept the risk" takes the owner's reason (the gate's note → outputs.accepted_risk) and lands nothing of the
// major upgrade. Acceptance tests written
// before the code. The cheaper checks are in ../security-workflow-159.test.js.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const { runSecurity } = require('../../helpers/security-run');

const LIMIT = { timeout: 180000 };
const COOKIE = { tool: 'osv-scanner', kind: 'dependency', major: true, package: 'cookie', fixed_version: '0.7.0', group: 'upgrade:cookie@0.7.0', findings: ['4444444444444444'] };
const MOCK = { suite: { major_tests: ['fail'] } };

test.describe('#159 security run, major upgrade', { concurrency: true }, () => {
  test('#159 the major upgrade is tried on its own branch, its tests run, and the run stops at major_gate with the results', LIMIT, async (t) => {
    const { transitions, gates, finished, stalled } = await runSecurity(t, { inputs: COOKIE, mockSequences: MOCK, answer: (ev) => (ev.step_id === 'major_gate' ? 'stop' : undefined) });
    assert.equal(stalled, null, stalled?.error);
    assert.ok(transitions.includes('try_major>major_tests'), transitions.join(', '));
    assert.ok(transitions.includes('major_tests>major_gate'), transitions.join(', '));
    const gate = gates.find((g) => g.step_id === 'major_gate');
    assert.ok(gate, 'the run asked at major_gate');
    assert.match(String(gate.message), /changelog/i);
    assert.match(String(gate.message), /fail/i, 'the failing tests');
    assert.deepEqual(['accept_risk', 'take_major'].filter((id) => !(gate.choices || []).some((c) => c.id === id)), []);
    assert.equal(transitions.some((x) => x.startsWith('major_gate>')), false, 'nothing after the gate without an answer');
    assert.notEqual(finished?.status, 'success');
  });

  test('#159 accepting the risk at major_gate keeps the reason and lands nothing of the major upgrade', LIMIT, async (t) => {
    const reason = 'cookie names are fixed in our code';
    const { events, transitions, finished, stalled } = await runSecurity(t, {
      inputs: COOKIE, mockSequences: MOCK,
      answer: (ev) => (ev.step_id === 'major_gate' ? { choice: 'accept_risk', note: reason } : undefined),
    });
    assert.equal(stalled, null, stalled?.error);
    assert.ok(transitions.some((x) => x.startsWith('major_gate>')), transitions.join(', '));
    assert.equal(events.some((e) => e.type === 'worktree.merged'), false, 'the major upgrade is not merged');
    assert.equal(transitions.some((x) => /^(push_main|ci)>|>(push_main|ci)$/.test(x)), false, transitions.join(', '));
    // the run's declared output accepted_risk carries the owner's reason (the Security tab marks the finding with it)
    assert.ok(JSON.stringify(finished?.outputs?.accepted_risk ?? null).includes(reason), JSON.stringify(finished?.outputs ?? null));
  });
});
