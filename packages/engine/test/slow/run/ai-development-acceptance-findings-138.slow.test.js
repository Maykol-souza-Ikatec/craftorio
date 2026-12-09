// workflows/feature.yaml, #138: a review finding on an acceptance file (the test writer's, which the
// developer may not edit) goes to the test writer (delegate) before develop, within the review loop;
// past the loop's limit the delegate is skipped and the run stops at human_review. After a resolved
// rebase with acceptance files, the test writer rechecks them before code_review, and that route
// shares resolve_merge→code_review's visit count (the 4th round goes to merge_blocked, no delegate).
// Whole mock runs (new transitions): the acceptance step's and the reviewer's answers are pinned
// (the mock's strings never name a real file), the rest is the generic mock.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { WorkflowRun } = require('../../../engine/workflow');
const { repoFromTemplate } = require('../../helpers/git-fixture');
process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', '..', 'workflows', 'feature.yaml');
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const RUN_TIMEOUT = 180000;

const ACC_FILE = 'test/app.acceptance.test.js';
const FINDING = 'The acceptance test still opens the "Health" tab, renamed "Quality" on main (simulated #138)';
const ACC = { branch: 'feat', commit: 'abc1234', committed: true, tests_added: [ACC_FILE], e2e_files: [], summary: 'Acceptance tests written first.' };
const json = (out) => Promise.resolve({ text: `\`\`\`json\n${JSON.stringify(out)}\n\`\`\`` });
const onAcceptance = { verdict: 'changes_requested', for_test_writer: FINDING, findings: [{ axis: 'spec', severity: 'major', file: `${ACC_FILE}:12`, line: 12, description: FINDING }] };
const approved = { verdict: 'approved', findings: [] };

// A whole feature.yaml mock run; `reviewer(visit)` gives the reviewer's code_review answer per visit
// (null: the generic mock), `resolve(visit)` resolve_merge's; gates get `answers[step]` or the first choice.
async function runFeature(t, { mockSequences, reviewer, resolve, answers = {} }) {
  const repo = repoFromTemplate(t);
  git(repo, 'switch', '-q', '-c', 'feat');
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-dev-138-runs-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const run = new WorkflowRun({
    file: WORKFLOW,
    inputs: { task: 'Add the feature', repo_path: repo, unit_tests: 'run_existing', e2e_tests: 'off' },
    mock: true, runsDir, mockSequences,
  });
  const turns = [];
  const visits = {};
  const original = run.sendToAgent.bind(run);
  run.sendToAgent = (agentName, prompt, opts = {}) => {
    const step = opts.stepId || null;
    turns.push({ agent: agentName, step, prompt: String(prompt) });
    const key = `${agentName}@${step}`;
    visits[key] = (visits[key] || 0) + 1;
    if (agentName === 'test_writer' && step === 'acceptance_tests') return json(ACC);
    if (reviewer && agentName === 'reviewer' && step === 'code_review') {
      const out = reviewer(visits[key]);
      if (out) return json(out);
    }
    if (agentName === 'developer' && step === 'resolve_merge') {
      return json(resolve ? resolve(visits[key]) : { resolved: true, blocked: false, summary: 'Rebased.', files_changed: ['src/app.js'], behaviour_changed: false, previous_head: 'abc0001', head: 'def0002' });
    }
    return original(agentName, prompt, opts);
  };
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') {
      const answer = ev.step_id in answers ? answers[ev.step_id] : ev.choices ? ev.choices[0].id : true;
      setImmediate(() => run.resolveApproval(ev.approval_id, answer));
    }
  });
  await run.start();
  const finished = events.find((e) => e.type === 'workflow.finished');
  const transitions = events.filter((e) => e.type === 'step.transition').map((e) => `${e.from}>${e.to}`);
  return { finished, transitions, turns, events };
}

const count = (list, x) => list.filter((y) => y === x).length;
const index = (turns, pred) => turns.map((x, i) => [x, i]).filter(([x]) => pred(x)).map(([, i]) => i);

describe('#138 acceptance findings runs (feature)', { concurrency: true }, () => {
  test('a review finding on an acceptance file goes to the test writer, then develop gets its answer and the review approves', { timeout: RUN_TIMEOUT }, async (t) => {
    const { finished, transitions, turns } = await runFeature(t, {
      mockSequences: { verdict: ['approved'], suite: { red_check: ['fail'], suite: ['pass'] } },
      reviewer: (visit) => (visit === 1 ? onAcceptance : approved),
    });
    assert.equal(finished.status, 'success', finished.error);
    const reviews = index(turns, (x) => x.agent === 'reviewer' && x.step === 'code_review');
    assert.equal(reviews.length >= 2, true, 'the review runs again after the fix round');
    const between = turns.slice(reviews[0] + 1, reviews[1]);
    const delegates = between.filter((x) => x.agent === 'test_writer' && x.step === 'code_review:delegate');
    assert.equal(delegates.length, 1, 'the test writer gets one turn on the finding');
    assert.equal(delegates[0].prompt.includes(FINDING), true, 'with the reviewer\'s finding');
    assert.equal(delegates[0].prompt.includes(ACC_FILE), true, 'and the acceptance file');
    const devAt = between.findIndex((x) => x.agent === 'developer' && x.step === 'develop');
    const delegateAt = between.findIndex((x) => x.step === 'code_review:delegate');
    assert.equal(devAt > delegateAt, true, 'the developer goes after the test writer');
    assert.match(between[devAt].prompt, /went to the test writer/, 'develop gets the test writer\'s answer');
    assert.equal(count(transitions, 'code_review>develop'), 1);
    assert.equal(transitions.includes('code_review>human_review'), false);
  });

  test('a finding on an acceptance file that keeps coming back stops at human_review after the review loop, the last round without a delegate', { timeout: 2 * RUN_TIMEOUT }, async (t) => {
    const { finished, transitions, turns, events } = await runFeature(t, {
      mockSequences: { verdict: ['approved'], suite: { red_check: ['fail'], suite: ['pass'] } },
      reviewer: () => onAcceptance,
      answers: { human_review: false }, // the owner rejects at the gate (an approve/reject gate, no choices)
    });
    const gateChoices = events.filter((e) => e.type === 'approval.requested').map((e) => `${e.step_id}:${(e.choices || []).map((c) => c.id).join('/')}`);
    assert.equal(finished.status === 'success', false, `the run is not merged automatically: ${transitions.join(', ')} | gates ${gateChoices.join(', ')}`);
    assert.equal(transitions.includes('code_review>human_review'), true, transitions.join(', '));
    const rounds = count(transitions, 'code_review>develop');
    assert.equal(rounds, 3, 'review_cycle: 3 fix rounds');
    const delegates = turns.filter((x) => x.agent === 'test_writer' && x.step === 'code_review:delegate');
    assert.equal(delegates.length, rounds, 'one test writer turn per fix round, none when the loop is exhausted');
    const lastReview = index(turns, (x) => x.agent === 'reviewer' && x.step === 'code_review').at(-1);
    assert.equal(turns.slice(lastReview + 1).some((x) => x.step === 'code_review:delegate'), false);
    const gate = events.find((e) => e.type === 'approval.requested' && e.step_id === 'human_review');
    assert.ok(gate, 'the human gate is asked, never bypassed');
    assert.ok(events.indexOf(gate) < events.indexOf(finished));
  });

  test('after a resolved rebase the test writer rechecks the acceptance files before each review; the 4th round goes to merge_blocked without it', { timeout: 2 * RUN_TIMEOUT }, async (t) => {
    const { finished, transitions, turns } = await runFeature(t, {
      mockSequences: { verdict: ['approved'], suite: { red_check: ['fail'], suite: ['pass'] }, action_errors: { clean_history: 4 } }, // #425: the merge is on clean_history's transition
      answers: { merge_blocked: 'stop' },
    });
    assert.equal(finished.status, 'failed');
    assert.match(finished.error, /merge_blocked/);
    assert.equal(count(transitions, 'resolve_merge>code_review'), 3, 'the shared visit count: 3 rounds back to the review');
    assert.equal(transitions.includes('resolve_merge>merge_blocked'), true);
    const resolves = index(turns, (x) => x.agent === 'developer' && x.step === 'resolve_merge');
    assert.equal(resolves.length, 4);
    const rechecks = turns.filter((x) => x.agent === 'test_writer' && x.step === 'resolve_merge:delegate');
    assert.equal(rechecks.length, 3, 'one recheck per round back to the review, none on the exhausted one');
    assert.equal(rechecks[0].prompt.includes(ACC_FILE), true, 'the recheck names the acceptance files');
    assert.equal(rechecks[0].prompt.includes('git diff abc0001 def0002'), true, 'and what the rebase changed');
    // each recheck comes before the next review
    for (const at of resolves.slice(0, 3)) {
      const next = turns.slice(at + 1);
      const recheckAt = next.findIndex((x) => x.step === 'resolve_merge:delegate');
      const reviewAt = next.findIndex((x) => x.agent === 'reviewer' && x.step === 'code_review');
      assert.equal(recheckAt >= 0 && recheckAt < reviewAt, true, 'the test writer rechecks before the review');
    }
    assert.equal(turns.slice(resolves[3] + 1).some((x) => x.step === 'resolve_merge:delegate'), false);
  });
});
