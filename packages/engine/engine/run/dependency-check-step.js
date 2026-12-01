// @ts-check
// `type: dependency_check` (#166): the dependencies a run's diff adds or changes, checked with no agent, as the
// steps of machine-steps.js (`runDependencyCheckStep`). packages/engine/domains/security/dependency-guard.js
// compares the manifests and lock files and judges each package (OSV MAL- and advisories, `npm audit signatures`,
// heuristics); the machine adapter (engine/machine-actions.js `dependencyCheckInputs`) reads the checkout and the
// base and gives the real lookups, or a simulated run's E2E facts (null: skipped, a mock run stops at no new gate).

'use strict';

const fs = require('fs');
const path = require('path');
const dependencyGuard = require('../../domains/security/dependency-guard');
const { render } = require('./templates');

const methods = {
  // `base`: a template, the branch the diff starts from (default HEAD); `from` (a template): the developer's step, whose
  // summary is the change's reason (default develop). Output: { kind: 'dependency_check', status: pass | gate |
  // fail | skipped, packages: [...], message, reason, round }: fail is a MAL- advisory or a failed signature, gate
  // a new direct dependency, a heuristic warning or an install script the owner did not allow yet (workspace
  // security/install-scripts.json); a lookup that did not answer is "Not checked" in the message, never a fail.
  async runDependencyCheckStep(step, st) {
    const output = { kind: 'dependency_check', round: st.visits, ...(await this.dependencyCheck(step)) };
    this.emitEvent('log', { level: output.status === 'pass' || output.status === 'skipped' ? 'info' : 'warn', kind: 'dependency_check', step_id: step.id, status: output.status, message: `${step.id}: ${output.message.split('\n')[0]}` });
    return output;
  },

  async dependencyCheck(step) {
    // `from` may be a template (security.yaml: the kind's fixer)
    const from = (step.from ? render(String(step.from), this.ctx).trim() : '') || 'develop';
    const reason = String(this.ctx.steps?.[from]?.output?.summary || '').trim();
    const skipped = (why, key, params = {}) => ({ status: 'skipped', packages: [], reason, message: `Dependencies not checked: ${why}.`, message_key: `engine.${key}`, message_params: params });
    const dir = this.ctx.worktree_dir;
    if (!this.machine.simulated && (!dir || !fs.existsSync(dir))) return skipped('the run has no checkout', 'dependency_check_no_checkout');
    const base = (step.base ? render(String(step.base), this.ctx).trim() : '') || 'HEAD';
    let inputs;
    try {
      inputs = await this.machine.dependencyCheckInputs({ dir, base, signal: this.abort.signal });
    } catch (e) {
      const error = String(e.message).split('\n')[0];
      return skipped(`the manifests could not be read (${error})`, 'dependency_check_unreadable', { error });
    }
    if (!inputs) return skipped('the project has no package.json', 'dependency_check_no_manifest');
    // the workspace holds the install scripts the owner allowed (<workspace>/runs/<run>, as refactor-proposals-steps.js)
    const root = path.dirname(path.dirname(this.runDir));
    const allowedScript = (name, version) => dependencyGuard.installScriptAllowed(root, name, version);
    const checked = await dependencyGuard.checkDependencies({ base: inputs.base, head: inputs.head, lookups: inputs.lookups, allowedScript });
    // the developer's reason per package (a simulated run's facts), else the developer's summary for the new ones
    // and the alternatives it names (an existing dependency or the standard library)
    const reasons = inputs.reasons || {};
    const alternatives = inputs.alternatives || {};
    const packages = checked.packages.map((p) => {
      const why = reasons[p.name] || (p.change === 'added' ? reason : '');
      const others = alternatives[p.name];
      return { ...p, ...(why ? { reason: why } : {}), ...(others?.length ? { alternatives: others } : {}) };
    });
    return { ...checked, packages, reason };
  },
};

module.exports = {
  methods,
};
