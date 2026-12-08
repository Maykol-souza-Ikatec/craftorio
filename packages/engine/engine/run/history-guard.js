// @ts-check
// #425 the run's history before it lands: `squash_history: true` (the clean_history step) squashes the run's
// branch into the merge agent's commits after its turn (`squashRunHistory`), and `wip_guard: true` (pr-pipeline's
// ci and pr_open) skips a turn that would push work-in-progress commits (`wipGuardOutput`, `agentAnswerUnlessWip`).
// `runCommitRange` reads the run's own commits as the commit check does. The git work lives in
// packages/engine/engine/worktree.js (cleanHistory, wipCommits) and history-clean.js.

'use strict';

const secretScan = require('../secret-scan');

const methods = {
  // #425 `squash_history: true` (the clean_history step, run by the merge agent): after its turn the engine
  // squashes the run's branch into output.commits (worktree.js cleanHistory: deterministic git, the tree
  // checked identical) → the output with `history` { status: cleaned | unchanged | refused | skipped, reason? },
  // which the step's transitions read (refused: the agent writes the messages again).
  async squashRunHistory(step, output) {
    const wt = this.worktree;
    if (!step.squash_history || !wt?.dir || !output || typeof output !== 'object') return output;
    const log = (level, message) => this.emitEvent('log', { level, message: `${step.id}: ${message}` });
    let r;
    try {
      r = await this.machine.cleanHistory({ dir: wt.dir, base: wt.base, commits: output.commits, own: await this.runCommitRange(), log });
    } catch (e) {
      r = { status: 'refused', reason: String(e?.message || e).split('\n')[0] };
      log('warn', `clean history failed: ${r.reason}`);
    }
    const history = { status: r.status, ...(r.reason ? { reason: r.reason } : {}), ...(r.before ? { before: r.before, after: r.after, replaced: r.replaced } : {}) };
    if (r.status === 'cleaned') this.emitEvent('worktree.history_cleaned', { step_id: step.id, branch: r.branch, before: r.before, after: r.after, replaced: r.replaced, commits: r.commits });
    return { ...output, history };
  },

  // #425: the run's own commits { revs, from } (secret-scan.js commitRange over secretScanRefs, as the commit check
  // reads them: origin/<base> in Remote, never a stale local base; a stacked run's parent branch left out), null
  // when they cannot be read (worktree.js cleanHistory / wipCommits then fall back to base..HEAD)
  async runCommitRange() {
    const dir = this.worktree?.dir;
    if (!dir || this.machine.simulated) return null;
    try {
      const range = await secretScan.commitRange(dir, { refs: this.secretScanRefs() });
      return { revs: secretScan.rangeArgs(range), from: range.from };
    } catch {
      return null;
    }
  },

  // #425 `wip_guard: true` (pr-pipeline's ci and pr_open, in a workflow with a clean_history step): before the
  // agent's turn pushes anything, the engine reads the run's commits; a work-in-progress one (worktree.js
  // wipCommits) skips the turn → { wip_commits: true, wip }, which the step's transitions send back to
  // clean_history. null: not a guarded step or nothing found, the turn runs.
  async wipGuardOutput(step) {
    const wt = this.worktree;
    if (!step.wip_guard || !wt?.dir || !this.wf.steps.some((s) => s.squash_history)) return null;
    const wip = await this.machine.wipCommits({ dir: wt.dir, base: wt.base, own: await this.runCommitRange() }).catch(() => []);
    if (!wip.length) return null;
    this.emitEvent('log', { level: 'warn', message: `${step.id}: ${wip.length} work-in-progress commit(s) on the branch (${wip.map((c) => `${c.sha.slice(0, 8)} "${c.subject}"`).join(', ')}): nothing pushed, back to the history step` });
    return { wip_commits: true, wip };
  },

  // The agent's answer for a step, unless wipGuardOutput skips the turn (#425).
  async agentAnswerUnlessWip(step, st) {
    return (await this.wipGuardOutput(step)) || this.agentStepAnswer(step, st);
  },
};

module.exports = {
  methods,
};
