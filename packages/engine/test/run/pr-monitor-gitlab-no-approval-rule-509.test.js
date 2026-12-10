// #509 GitLab CE (and EE projects with no approval rule): the approvals endpoint answers `approved: false` for an
// MR nobody approved, with `approvals_required` / `approvals_left` null or 0. Nothing requires an approval, so the
// PR monitor's review line reads `none` and the run's auto-merge merges the green MR (packages/engine/domains/run/run-pr.js,
// glMonitor). The CLIs are replaced by `reader(cmd, args)` answering fake glab JSON, as in pr-monitor-read-809.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const runPr = require('../../domains/run/run-pr');

const GL_URL = 'https://gitlab.example.com/acme/app/-/merge_requests/7';
const glMr = (extra) => ({
  iid: 7, project_id: 99, state: 'opened', draft: false, work_in_progress: false, has_conflicts: false,
  detailed_merge_status: 'mergeable', head_pipeline: { id: 555, status: 'success' }, ...extra,
});
function glReader(mr, approvals) {
  return async (cmd, args) => {
    const line = args.join(' ');
    if (cmd === 'glab' && args[0] === 'mr' && args[1] === 'view') return mr;
    if (cmd === 'glab' && args[0] === 'api' && /\/approvals\b/.test(line)) return approvals;
    if (cmd === 'glab' && args[0] === 'api' && /\/(reviewers|discussions)\b/.test(line)) return [];
    throw new Error(`unexpected command: ${cmd} ${line}`);
  };
}
const read = (mr, approvals) => runPr.fetchPrMonitor({ url: GL_URL }, { reader: glReader(mr, approvals) });
const verdict = (card) => [
  card.review?.status, card.result?.ready, runPr.mergeOptions(card).merge, runPr.autoMergeDecision(card, { enabled: true }).action,
];

test('#509 GitLab CE: a green, mergeable MR with no approval rule (approved false, nothing left) is ready and auto-merges', async () => {
  const ce = await read(glMr({}), { approved: false, approvals_required: null, approvals_left: null, approved_by: [] });
  const noRule = await read(glMr({}), { approved: false, approvals_required: 0, approvals_left: 0, approved_by: [] });
  assert.deepEqual(
    { ce: verdict(ce), noRule: verdict(noRule) },
    { ce: ['none', true, true, 'merge'], noRule: ['none', true, true, 'merge'] },
  );
});

test('#509 GitLab: an approval still missing keeps the MR waiting for its review', async () => {
  const left = await read(glMr({ detailed_merge_status: 'not_approved' }), { approved: false, approvals_required: 1, approvals_left: 1, approved_by: [] });
  const notApproved = await read(glMr({ detailed_merge_status: 'not_approved' }), { approved: false, approvals_required: null, approvals_left: null, approved_by: [] });
  assert.deepEqual(
    { left: verdict(left), notApproved: verdict(notApproved) },
    { left: ['required', false, false, 'wait'], notApproved: ['required', false, false, 'wait'] },
  );
});
