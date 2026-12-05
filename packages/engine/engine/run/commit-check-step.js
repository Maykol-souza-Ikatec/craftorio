// @ts-check
// `type: commit_check` (#279): the commit messages of the run's own commits (base..HEAD, merges left out) checked
// against Conventional Commits, `type(scope)!: subject (#n)`, with no agent and no model call
// (packages/engine/engine/conventional-commits.js checkRunCommits). A project that keeps its own convention
// (`.craftorio/project.yaml` `commit_convention: free`) passes. A failure names each offending subject and the
// expected form; the workflow sends it back to the developer like a rule finding (workflows/feature.yaml).

'use strict';

const fs = require('fs');
const { checkRunCommits } = require('../conventional-commits');
const { render } = require('./templates');

const methods = {
  // `base`: a template, the branch the run's commits start from (default HEAD: nothing to check). Output:
  // { kind: 'commit_check', status: pass | fail | skipped, findings, message, round }; skipped without a checkout,
  // in a simulated run (its mock commits are not the agents' messages) or when the commits cannot be read.
  async runCommitCheckStep(step, st) {
    const dir = this.ctx.worktree_dir;
    const base = (step.base ? render(String(step.base), this.ctx).trim() : '') || 'HEAD';
    const skipped = (why) => ({ status: 'skipped', findings: [], message: `Commit check skipped: ${why}.` });
    let result;
    if (!dir || !fs.existsSync(dir)) result = skipped('the run has no checkout');
    else if (this.machine?.simulated) result = skipped('a simulated run');
    else {
      try {
        const r = await checkRunCommits({ dir, base });
        result = {
          ...r,
          message: r.status === 'pass' ? 'Every commit message of the run is a Conventional Commit.'
            : `${r.findings.length} commit message(s) of the run are not Conventional Commits:\n${r.findings.map((f) => `- ${f}`).join('\n')}`,
        };
      } catch (e) {
        result = skipped(`the run's commits could not be read (${String(e.message).split('\n')[0]})`);
      }
    }
    const output = { kind: 'commit_check', round: st.visits, ...result };
    this.emitEvent('log', { level: output.status === 'fail' ? 'warn' : 'info', kind: 'commit_check', step_id: step.id, status: output.status, message: `${step.id}: ${output.message.split('\n')[0]}` });
    return output;
  },
};

module.exports = { methods };
