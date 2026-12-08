// @ts-check
// resolve_merge's rebase (#252): the engine, not the developer, hands a test conflict to the test
// writer, and a failed step never leaves the checkout mid-rebase.
// - `handsOverTests(step)`: the step routes `output.test_conflict` to a delegate (resolve_merge in
//   workflows/feature.yaml): there, protected files the developer's turn changed beyond a pure
//   combination of both sides (#380) are not refused (run/sessions.js sendToAgent).
// - `handOverTestConflict(dir, files, text)`: each such file the rebase had in conflict is put back in
//   conflict (git's resolve-undo: `update-index --unresolve`, then `checkout -m`), and the answer gets
//   `test_conflict` naming the files, the commit being replayed and both sides, so the step's route
//   hands them to the test writer. An answer without valid json is left to the refusal.
// - `markRebaseCommit(dir, text)`: the answer of a turn that ends mid-rebase gets `rebase_commit`, the
//   commit being replayed (REBASE_HEAD): the test_conflict route counts its visits per commit
//   (`visits_per`, run/transitions.js applyCounters).
// - `rebaseState(dir)` / `abortRebase(dir)`: a rebase in progress, and putting the branch back on its last
//   commit (`git rebase --abort`).
// - `claimRebase(run, step, st, again)` / `abortOwnRebase(run, step, st)`: workflow.js runStep; a step
//   that started without a rebase in progress owns the one it starts, aborted when the step fails or
//   the run leaves it (a gate such as merge_blocked, an exhausted route).

'use strict';

const fs = require('fs');
const path = require('path');
const worktree = require('../worktree');
const { extractJson } = require('./outputs');

const git = (args, cwd) => worktree.git(args, cwd);
const read = (file) => {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; }
};
const short = (sha) => String(sha || '').slice(0, 10);

const handsOverTests = (step) => (step?.transitions || []).some((t) => t.delegate && /\boutput\.test_conflict\b/.test(String(t.when || '')));

// → { gitDir, origHead, replaying } of the rebase in progress in `dir`, or null (none, or not a git folder)
async function rebaseState(dir) {
  if (!dir) return null;
  const gitDir = await git(['rev-parse', '--absolute-git-dir'], dir).catch(() => null);
  if (!gitDir) return null;
  for (const d of ['rebase-merge', 'rebase-apply']) {
    if (!fs.existsSync(path.join(gitDir, d))) continue;
    return { gitDir, origHead: read(path.join(gitDir, d, 'orig-head')) || null, replaying: read(path.join(gitDir, 'REBASE_HEAD')) || null };
  }
  return null;
}

// `git rebase --abort` when a rebase is in progress → { head } the branch is back on, or null
async function abortRebase(dir) {
  if (!(await rebaseState(dir))) return null;
  await git(['rebase', '--abort'], dir);
  return { head: await git(['rev-parse', 'HEAD'], dir) };
}

// the answer's json object, or null
function answerObject(text) {
  try {
    const out = extractJson(text);
    return out && typeof out === 'object' && !Array.isArray(out) ? out : null;
  } catch { return null; }
}

const withAnswer = (text, out) => `${text}\n\n\`\`\`json\n${JSON.stringify(out, null, 2)}\n\`\`\``;

// the turn ended mid-rebase: the commit being replayed goes in the answer → the new text, or null
async function markRebaseCommit(dir, text) {
  const replaying = (await rebaseState(dir))?.replaying;
  const out = replaying ? answerObject(text) : null;
  if (!out || out.rebase_commit === replaying) return null;
  return withAnswer(text, { ...out, rebase_commit: replaying });
}

// → { text, files, commit } with the answer's `test_conflict`, or null when the answer has no json
async function handOverTestConflict(dir, files, text) {
  const out = answerObject(text);
  if (!out) return null;
  const state = await rebaseState(dir);
  const lines = [];
  for (const file of files) {
    let back = false;
    if (state) {
      // a file that was never in conflict has no resolve-undo record: it stays as the developer left it
      back = await git(['update-index', '--unresolve', '--', file], dir)
        .then(() => git(['ls-files', '-u', '--', file], dir))
        .then((unmerged) => (unmerged ? git(['checkout', '-m', '--', file], dir).then(() => true) : false))
        .catch(() => false);
    }
    lines.push(`- ${file}: ${back ? 'back in conflict (git wrote the markers again)' : 'the developer\'s version is in the working tree'}`);
  }
  const subject = state?.replaying ? await git(['log', '-1', '--format=%s', state.replaying], dir).catch(() => '') : '';
  const where = state
    ? [`The rebase is in progress, replaying ${short(state.replaying) || 'a commit'}${subject ? ` (${subject})` : ''} of the branch (${short(state.origHead)}).`,
      'Both sides: `git show :2:<file>` is the base\'s version, `git show :3:<file>` the branch\'s (for a file not in conflict any more: `git show HEAD:<file>` and `git show REBASE_HEAD:<file>`).']
    : ['The rebase is finished: the resolution is committed. Rewrite each file so it combines the base\'s and the branch\'s versions (`git log -p -- <file>` shows both), then commit.'];
  const handed = [
    'The engine handed these protected test files to you: the developer\'s resolution of the rebase\'s conflict wrote or dropped test lines (a file may only combine both sides), so the developer may not finish it (#252):',
    ...lines,
    ...where,
    'Combine both sides: keep every line either side added (for a scenario both runs extended: the tags of both issues on one tag line, both runs\' steps and comments kept). Name each scenario you combined in your answer.',
  ].join('\n');
  const answer = { ...out, test_conflict: [out.test_conflict, handed].filter(Boolean).join('\n\n') };
  if (state?.replaying) answer.rebase_commit = state.replaying;
  return { text: withAnswer(text, answer), files, commit: state?.replaying || null };
}

// the working folder of a step that hands test conflicts over, or null
function stepDir(run, step) {
  const agent = typeof step.agent === 'string' ? run.wf.agents?.[step.agent] : null;
  return agent && handsOverTests(step) ? run.workingDir({ ...(run.wf.defaults || {}), ...agent }) : null;
}

// workflow.js runStep, before the turn: a visit that does not come from the step itself (its
// test_conflict route) and finds no rebase in progress owns the rebase it starts (st.ownsRebase: the
// folder); a rebase already in progress (the user's, outside a run worktree) is never claimed
async function claimRebase(run, step, st, again) {
  const dir = stepDir(run, step);
  if (dir && !again) st.ownsRebase = (await rebaseState(dir)) ? null : dir;
}

// `git rebase --abort` of the rebase the step owns and left in progress (it failed, or the run leaves
// it) → the sentence for the error and the gate ('' when there was none), also logged; a failed abort
// is reported, never thrown
async function abortOwnRebase(run, step, st) {
  const dir = st.ownsRebase;
  if (!dir) return '';
  /** @type {{ head?: string, error?: string } | null} */
  const res = await abortRebase(dir).catch((e) => ({ error: e.message }));
  if (!res) return '';
  const message = res.error
    ? `The rebase ${step.id} left in progress could not be aborted (${res.error}): run \`git rebase --abort\` in ${dir} before a Retry.`
    : `The rebase it left in progress was aborted (git rebase --abort): the branch is back on its last commit ${short(res.head)}, so a Retry starts a clean rebase.`;
  run.emitEvent('log', { level: res.error ? 'error' : 'warn', kind: 'rebase_aborted', step_id: step.id, message: `${step.id}: ${message}` });
  return message;
}

module.exports = {
  abortOwnRebase,
  abortRebase,
  claimRebase,
  handOverTestConflict,
  handsOverTests,
  markRebaseCommit,
  rebaseState,
};
