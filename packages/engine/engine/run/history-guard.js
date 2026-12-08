// @ts-check
// #425 the run's history before it lands: `squash_history: true` (the clean_history step) squashes the run's
// branch into the merge agent's commits after its turn (`squashRunHistory`), and `wip_guard: true` (pr-pipeline's
// ci and pr_open) skips a turn that would push work-in-progress commits (`wipGuardOutput`, `agentAnswerUnlessWip`).
// `runCommitRange` reads the run's own commits as the commit check does. The git work lives in
// packages/engine/engine/worktree.js (cleanHistory, wipCommits) and history-clean.js.
// #467 `ensureRunPrCloses`: once a `wip_guard` step answers with its pr_url, the PR/MR's description closes the run's
// issues (packages/engine/engine/pr-closing.js).

'use strict';

const path = require('path');
const secretScan = require('../secret-scan');
const { runClosingIssues } = require('./closing-issues');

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

  // The agent's answer for a step, unless wipGuardOutput skips the turn (#425); #467 then the PR's closing lines.
  async agentAnswerUnlessWip(step, st) {
    const skipped = await this.wipGuardOutput(step);
    if (skipped) return skipped;
    return this.ensureRunPrCloses(step, await this.agentStepAnswer(step, st));
  },

  // #467: the step that opens or updates the run's PR/MR (`wip_guard`: pr-pipeline's ci and pr_open) answered with
  // its pr_url: the engine makes sure the description closes the run's issues (pr-closing.js through the machine
  // adapter; none when the run keeps its issue open, closing-issues.js). A read or save that fails is a warning, never
  // the step's failure: the safety net is the issue, the PR stays as the agent wrote it.
  async ensureRunPrCloses(step, output) {
    const url = output && typeof output === 'object' ? String(output.pr_url || '').trim() : '';
    // the PR/MR's own repository: its `Closes #n` closes #n there (origin may be a fork)
    const issues = url && step.wip_guard ? runClosingIssues({ issues: this.issues, inputs: this.inputs, vars: this.ctx.vars }, { repo: url }) : [];
    if (!issues.length || !this.machine.ensurePrCloses) return output;
    const log = (level, message) => this.emitEvent('log', { level, step_id: step.id, message: `${step.id}: ${message}` });
    try {
      const r = await this.machine.ensurePrCloses({ url, issues, dir: path.join(this.runDir, 'pr') });
      if (r.added?.length) log('info', `the description of ${url} did not close ${r.added.map((n) => `#${n}`).join(', ')}: added ${r.added.map((n) => `"Closes #${n}"`).join(', ')}`);
    } catch (e) {
      log('warn', `could not check that ${url} closes ${issues.map((n) => `#${n}`).join(', ')}: ${String(e?.message || e).split('\n')[0]}`);
    }
    return output;
  },
};

module.exports = {
  methods,
};
