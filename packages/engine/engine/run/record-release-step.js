// @ts-check
// #304 `type: record_release` (sdlc-release), a step without an agent as those of machine-steps.js
// (`runRecordReleaseStep`, a WorkflowRun method mixed in by workflow.js): the initiative of the release's work item moves to
// `stage: released` with the version that shipped it. packages/engine/engine/record-docs-step.js
// (recordRelease) writes and commits it.

'use strict';

const { recordRelease } = require('../record-docs-step');
const { render } = require('./templates');

const methods = {
  // #304 `type: record_release` (sdlc-release): the initiative of `item` (default inputs.item) moves to
  // `stage: released` with the version that shipped its last issue (record-docs-step.js recordRelease). The
  // version and issues come from `from`'s output (default record: its `version`, `issues`), `version` / `branch`
  // (default sdlc-release/<item>-<run id>) may be templates; in the run's own worktree (the documents repository
  // when they live apart), a simulation writes nothing. Output: { kind: 'record_release', status: recorded |
  // skipped | invalid, commit, files, problems, version, message }.
  async runRecordReleaseStep(step) {
    const inputs = this.ctx.inputs || {};
    const item = (step.item ? render(String(step.item), this.ctx) : String(inputs.item ?? '')).trim();
    const from = this.ctx.steps?.[step.from || 'record']?.output || {};
    const version = (step.version ? render(String(step.version), this.ctx) : String(from.version ?? '')).trim();
    const issues = Array.isArray(from.issues) ? from.issues : String(from.issues ?? '').split(',').filter((s) => s.trim());
    const branch = (step.branch ? render(String(step.branch), this.ctx) : `sdlc-release/${item}-${this.runId}`).trim();
    const folder = String(inputs.docs_folder || '').trim() || undefined;
    const skipped = (message) => ({ kind: 'record_release', status: 'skipped', item, version, commit: null, files: [], problems: [], message });
    let output;
    if (this.machine.simulated) output = skipped(`Simulated: the initiative ${folder || 'docs/work'}/${item}/intent.md would be released in ${version || '(no version)'}.`);
    else if (!this.worktree || !this.ctx.worktree_dir) output = skipped('The run has no worktree of its own: nothing is written in the repository folder.');
    else {
      try {
        output = await recordRelease(this.ctx.worktree_dir, { item, version, issues, branch, folder });
      } catch (e) {
        output = { ...skipped(`Nothing recorded: ${e.message}`), status: 'invalid' };
      }
    }
    const problems = (output.problems || []).map((p) => `- ${p.file}: ${p.message}`).join('\n');
    this.emitEvent('log', { level: output.status === 'invalid' ? 'warn' : 'info', kind: 'record_release', step_id: step.id, status: output.status, message: `${step.id}: ${output.message}${problems ? `\n${problems}` : ''}` });
    return output;
  },
};

module.exports = {
  methods,
};
