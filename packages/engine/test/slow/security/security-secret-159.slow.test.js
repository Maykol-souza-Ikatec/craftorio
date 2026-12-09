// #159 workflows/security.yaml, the leaked-secret branch, whole mock runs: fix_secret replaces the secret (an
// environment variable or the secret store), final_check runs gitleaks again on its recorded output (clean), the
// run stops at rotation_gate (revoke / rotate), then asks a SEPARATE history_gate (git filter-repo); the history is
// rewritten (rewrite_history) only on its explicit `rewrite`, never otherwise. Acceptance tests written before
// the code. The cheaper checks are in ../security-workflow-159.test.js.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const { demoOutputs } = require('../../../domains/security/security-demo');
const { runSecurity } = require('../../helpers/security-run');

const LIMIT = { timeout: 180000 };
const SECRET = { tool: 'gitleaks', kind: 'secret', major: false, package: '', fixed_version: '', rule: 'stripe-access-token', file: 'config/payments.js', group: 'finding:5555555555555555', findings: ['5555555555555555'] };
const clean = () => ({ ...structuredClone(demoOutputs()), gitleaks: [], alerts: { ...structuredClone(demoOutputs().alerts), secretScanning: [] } });
const MOCK = { security_rerun: { final_check: [clean()] } };
// the subjects of main's commits (the template repository has one: "base")
const log = (repo) => execFileSync('git', ['log', '--format=%s', 'main'], { cwd: repo }).toString().trim();
// the history gate's answer that is not the rewrite
const keep = (ev) => (ev.choices || []).map((c) => c.id).find((id) => id !== 'rewrite');

test.describe('#159 security run, leaked secret', { concurrency: true }, () => {
  test('#159 the run stops at the rotation gate with the revoke and rotate steps; nothing is rewritten', LIMIT, async (t) => {
    const { gates, visited, finished, stalled } = await runSecurity(t, { inputs: SECRET, mockSequences: MOCK, answer: (ev) => (ev.step_id === 'rotation_gate' ? 'stop' : undefined) });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(visited.includes('fix_secret'), true, visited.join(', '));
    const rotation = gates.find((g) => g.step_id === 'rotation_gate');
    assert.ok(rotation, gates.map((g) => g.step_id).join(', '));
    assert.match(String(rotation.message), /revoke/i);
    assert.match(String(rotation.message), /rotat/i);
    assert.equal(gates.some((g) => g.step_id === 'history_gate'), false, 'the history gate comes after');
    assert.equal(visited.includes('rewrite_history'), false);
    assert.notEqual(finished?.status, 'success');
  });

  test('#159 a separate history gate states the consequences; without its yes the history is never rewritten', LIMIT, async (t) => {
    const { gates, visited, repo, stalled } = await runSecurity(t, {
      inputs: SECRET, mockSequences: MOCK,
      answer: (ev) => (ev.step_id === 'history_gate' ? keep(ev) : undefined),
    });
    assert.equal(stalled, null, stalled?.error);
    const ids = gates.map((g) => g.step_id);
    assert.ok(ids.indexOf('rotation_gate') >= 0 && ids.indexOf('history_gate') > ids.indexOf('rotation_gate'), ids.join(', '));
    const history = gates.find((g) => g.step_id === 'history_gate');
    assert.match(String(history.message), /git filter-repo/);
    assert.match(String(history.message), /re-?clone/i);
    assert.match(String(history.message), /force[- ]push/i);
    assert.equal(visited.includes('rewrite_history'), false, 'no rewrite without the yes');
    assert.equal(log(repo), 'base', 'the history of main is the one the run started from');
  });

  test('#159 the history gate\'s explicit yes runs rewrite_history', LIMIT, async (t) => {
    const { transitions, stalled } = await runSecurity(t, {
      inputs: SECRET, mockSequences: MOCK,
      answer: (ev) => (ev.step_id === 'history_gate' ? 'rewrite' : undefined),
    });
    assert.equal(stalled, null, stalled?.error);
    assert.ok(transitions.includes('history_gate>rewrite_history'), transitions.join(', '));
  });
});
