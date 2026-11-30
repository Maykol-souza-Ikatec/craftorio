// #188 workflows/security.yaml in Remote mode, whole mock runs: after the fix, the review and the suite, the PR
// steps of fragments/pr-pipeline.yaml (ci, pr_monitor) get the run's branch (never `Branch: ``), and a CI failure
// goes to an agent of the workflow: dependency_fixer for a dependency finding, code_fixer for a code finding
// (never the `developer` Security does not have: "Unknown agent: developer"). The mock CI answers pending,
// failed, pending, success (providers.js), so every run below reaches the CI-failure delegation once.
// Acceptance tests written before the code.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const { demoOutputs } = require('../../domains/security/security-demo');
const { runSecurity } = require('../helpers/security-run');

const LIMIT = { timeout: 180000 };
const LODASH = { tool: 'npm-audit', kind: 'dependency', major: false, package: 'lodash', fixed_version: '4.17.21', group: 'upgrade:lodash@4.17.21', findings: ['1111111111111111', '2222222222222222'] };
const PLATFORM_CODE = { tool: 'platform-alerts', kind: 'code', major: false, package: '', fixed_version: '', rule: 'js/path-injection', file: 'src/files.js', group: 'finding:4444444444444444', findings: ['4444444444444444'] };

function withoutLodash() {
  const demo = structuredClone(demoOutputs());
  delete demo.npmAudit.vulnerabilities.lodash;
  demo.osv.results[0].packages = demo.osv.results[0].packages.filter((p) => p.package.name !== 'lodash');
  demo.alerts.dependabot = demo.alerts.dependabot.filter((a) => a.dependency.package.name !== 'lodash');
  return demo;
}

const stepOf = (e) => String(e.step_id || '').split(':')[0];
const prompts = (events, id) => events.filter((e) => e.type === 'session.message_sent' && e.step_id === id).map((e) => String(e.prompt || ''));
const delegations = (events) => events.filter((e) => e.type === 'log' && / delegated to /.test(String(e.message))).map((e) => String(e.message));
// the branch the ci prompt names: `Branch: \`<name>\``
const branchesNamed = (events) => prompts(events, 'ci').map((p) => (p.match(/Branch: `([^`]*)`/) || [])[1]);

test.describe('#188 security run in Remote mode: the PR steps', { concurrency: true }, () => {
  test('#188 a dependency fix goes through ci and pr_monitor naming a non-empty branch, and a CI failure goes to dependency_fixer', LIMIT, async (t) => {
    const { events, visited, finished, stalled } = await runSecurity(t, {
      inputs: { ...LODASH, mode: 'remote' },
      mockSequences: { security_rerun: { final_check: [withoutLodash()] } },
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(visited.includes('fix_dependency'), true, visited.join(', '));
    const named = branchesNamed(events);
    assert.ok(named.length >= 1, 'the ci step ran with a prompt naming a branch');
    assert.deepEqual(named.filter((b) => !b), [], `every ci prompt names a branch: ${JSON.stringify(named)}`);
    assert.deepEqual(delegations(events), ['ci delegated to dependency_fixer']);
    assert.equal(events.some((e) => stepOf(e) === 'ci' && /Unknown agent/i.test(JSON.stringify(e))), false, 'no unknown agent');
    assert.equal(visited.includes('pr_monitor'), true, visited.join(', '));
    assert.equal(finished?.status, 'success', finished?.error);
  });

  test('#188 a code fix in Remote mode sends its CI failure to code_fixer and opens its PR', LIMIT, async (t) => {
    const { events, visited, finished, stalled } = await runSecurity(t, {
      inputs: { ...PLATFORM_CODE, mode: 'remote' },
      answer: (ev) => (ev.step_id === 'unproven_gate' ? 'go_on' : undefined),
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(visited.includes('fix_code'), true, visited.join(', '));
    const named = branchesNamed(events);
    assert.ok(named.length >= 1, 'the ci step ran');
    assert.deepEqual(named.filter((b) => !b), [], JSON.stringify(named));
    assert.deepEqual(delegations(events), ['ci delegated to code_fixer']);
    assert.equal(visited.includes('pr_monitor'), true, visited.join(', '));
    assert.equal(finished?.status, 'success', finished?.error);
  });

  test('#188 in a worktree of its own, the run is on a named branch when ci starts, and the ci prompt names that branch', LIMIT, async (t) => {
    let dir = null;
    const heads = [];
    const { events, visited, finished, stalled } = await runSecurity(t, {
      inputs: { ...LODASH, mode: 'remote' },
      mockSequences: { security_rerun: { final_check: [withoutLodash()] } },
      worktrees: true,
      onEvent: (ev) => {
        if (ev.type === 'worktree.ready') dir = ev.work_dir || ev.dir || dir;
        if (ev.type === 'session.message_sent' && ev.step_id === 'ci' && dir) {
          let head = '';
          try { head = execFileSync('git', ['-C', dir, 'symbolic-ref', '--short', '-q', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { head = ''; }
          heads.push(head);
        }
      },
    });
    assert.equal(stalled, null, stalled?.error);
    assert.equal(dir !== null, true, 'the run had a worktree');
    assert.ok(heads.length >= 1, `ci ran: ${visited.join(', ')}`);
    assert.deepEqual(heads.filter((h) => !h), [], `the worktree is never on a detached HEAD at ci: ${JSON.stringify(heads)}`);
    const named = branchesNamed(events);
    assert.deepEqual(named, heads, 'the ci prompt names the worktree\'s branch');
    assert.equal(finished?.status, 'success', finished?.error);
  });
});
