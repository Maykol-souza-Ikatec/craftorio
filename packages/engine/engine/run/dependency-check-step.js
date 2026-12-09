// @ts-check
// `type: dependency_check` (#166): the dependencies a run's diff adds or changes, checked with no agent, as the
// steps of machine-steps.js (`runDependencyCheckStep`). packages/engine/domains/security/dependency-guard.js
// compares the manifests and lock files and judges each package (OSV MAL- and advisories, `npm audit signatures`,
// heuristics); the machine adapter (engine/machine-actions.js `dependencyCheckInputs`) reads the checkout and the
// base and gives the real lookups, or a simulated run's E2E facts (null: skipped, a mock run stops at no new gate).

'use strict';

const fs = require('fs');
const path = require('path');
const { service } = require('./step-registry');
const dependencyGuard = () => service('dependencyGuard');
const { render } = require('./templates');

const keyOf = (p) => `${p.name}@${p.version}`;
const approvedAnswer = (out) => !!out && (out.choice === 'approve' || out.approved === true || out.approved === 'approve');

// the developer's own words per new direct dependency: its answer's `new_dependencies` [{ name, reason,
// alternatives }] (the command guide asks for it, checkout.js depsGuide) → { reasons, alternatives } by name
function developerNotes(output) {
  const reasons = {};
  const alternatives = {};
  for (const d of Array.isArray(output?.new_dependencies) ? output.new_dependencies : []) {
    const name = typeof d?.name === 'string' ? d.name.trim() : '';
    if (!name) continue;
    if (typeof d.reason === 'string' && d.reason.trim()) reasons[name] = dependencyGuard().oneLine(d.reason);
    if (Array.isArray(d.alternatives)) alternatives[name] = d.alternatives.map((a) => dependencyGuard().oneLine(a)).filter(Boolean).slice(0, 5);
  }
  return { reasons, alternatives };
}

const methods = {
  // `base`: a template, the branch the diff starts from (default HEAD; compared from its merge-base with the
  // checkout); `from` (a template): the developer's step, whose `new_dependencies` (else its summary) gives each
  // new direct dependency's reason (default develop). Output: { kind: 'dependency_check', status: pass | gate |
  // fail | skipped, packages: [...], message, reason, round, approved_keys, gate_visits }: fail is a MAL- advisory
  // or a failed signature, gate a new direct dependency, a heuristic warning, an install script the owner did
  // not allow yet (workspace security/install-scripts.json) or OSV / the signatures not checked, or (#395) a base
  // found neither locally nor on origin (no package listed, `not_checked` names it). approved_keys:
  // the name@version the owner approved at this check's gate earlier in the run: a later round opens the gate
  // only for what changed since.
  async runDependencyCheckStep(step, st) {
    const output = { kind: 'dependency_check', round: st.visits, ...(await this.dependencyCheck(step)) };
    this.emitEvent('log', { level: output.status === 'pass' || output.status === 'skipped' ? 'info' : 'warn', kind: 'dependency_check', step_id: step.id, status: output.status, message: `${step.id}: ${output.message.split('\n')[0]}` });
    return output;
  },

  // the gate steps showing this check (`dependencies: <step>`), and the name@version already approved there:
  // the previous round's approved keys, plus its packages when one of those gates was approved since
  dependencyApprovals(step) {
    const gates = (this.wf?.steps || []).filter((s) => s.dependencies === step.id).map((s) => this.ctx.steps?.[s.id]).filter(Boolean);
    const gateVisits = gates.reduce((n, g) => n + (g.visits || 0), 0);
    const prev = this.ctx.steps?.[step.id]?.output;
    const approved = new Set(prev?.kind === 'dependency_check' && Array.isArray(prev.approved_keys) ? prev.approved_keys : []);
    if (prev?.kind === 'dependency_check' && gateVisits > (prev.gate_visits || 0) && gates.some((g) => approvedAnswer(g.output))) {
      for (const p of prev.packages || []) if (!p.malicious?.length && p.signature !== 'failed') approved.add(keyOf(p));
    }
    return { approved: [...approved].sort(), gateVisits };
  },

  async dependencyCheck(step) {
    // `from` may be a template (security.yaml: the kind's fixer)
    const from = (step.from ? render(String(step.from), this.ctx).trim() : '') || 'develop';
    const devOutput = this.ctx.steps?.[from]?.output;
    const reason = String(devOutput?.summary || '').trim();
    const skipped = (why, key, params = {}) => ({ status: 'skipped', packages: [], reason, message: `Dependencies not checked: ${why}.`, message_key: `engine.${key}`, message_params: params });
    const dir = this.ctx.worktree_dir;
    if (!this.machine.simulated && (!dir || !fs.existsSync(dir))) return skipped('the run has no checkout', 'dependency_check_no_checkout');
    const base = (step.base ? render(String(step.base), this.ctx).trim() : '') || 'HEAD';
    let inputs;
    try {
      // #395: the base resolves as the run's worktree started from it (origin/<base> first for a remote run)
      inputs = await this.machine.dependencyCheckInputs({ dir, base, signal: this.abort.signal, remote: this.worktree?.remote !== false });
    } catch (e) {
      const error = String(e.message).split('\n')[0];
      return skipped(`the manifests could not be read (${error})`, 'dependency_check_unreadable', { error });
    }
    if (!inputs) return skipped('the project has no package.json', 'dependency_check_no_manifest');
    // #395: no base to compare with: the owner is told at the gate, with no package listed (an empty base snapshot
    // would show the whole lockfile as added)
    if (inputs.missingBase) {
      const missing = String(inputs.missingBase);
      const { approved, gateVisits } = this.dependencyApprovals(step);
      return {
        approved_keys: approved, gate_visits: gateVisits,
        status: 'gate', packages: [], reason,
        message: `Dependencies not compared: the base "${missing}" was found neither as a local branch nor as origin/${missing}.`,
        message_key: 'engine.dependency_check_base_missing', message_params: { base: missing },
        not_checked: [`the base "${missing}" (not found locally nor on origin)`],
      };
    }
    // the workspace holds the install scripts the owner allowed (<workspace>/runs/<run>, as refactor-proposals-steps.js)
    const root = path.dirname(path.dirname(this.runDir));
    const allowedScript = (name, version) => dependencyGuard().installScriptAllowed(root, name, version);
    const { approved, gateVisits } = this.dependencyApprovals(step);
    const checked = await dependencyGuard().checkDependencies({ base: inputs.base, head: inputs.head, lookups: inputs.lookups, allowedScript, approved, registries: inputs.registries || [], signal: this.abort.signal });
    // each new direct dependency's reason and alternatives: the developer's `new_dependencies` (a simulated run:
    // its facts), else its summary; never on a transitive package or an update
    const notes = developerNotes(devOutput);
    const reasons = { ...notes.reasons, ...(inputs.reasons || {}) };
    const alternatives = { ...notes.alternatives, ...(inputs.alternatives || {}) };
    const summary = dependencyGuard().oneLine(reason);
    const packages = checked.packages.map((p) => {
      const newDirect = p.direct && p.change === 'added';
      // the developer names an alias by the name in package.json (`alias`), the checks by the real one
      const why = reasons[p.name] || (p.alias && reasons[p.alias]) || (newDirect ? summary : '');
      const others = alternatives[p.name] || (p.alias && alternatives[p.alias]);
      return { ...p, ...(why ? { reason: why } : {}), ...(others?.length ? { alternatives: others } : {}) };
    });
    return { ...checked, packages, reason, approved_keys: approved, gate_visits: gateVisits };
  },
};

module.exports = {
  methods,
};
