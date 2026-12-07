// @ts-check
// The run's auto-merge from the PR monitor (#422, split from transitions.js like pr-fix.js): with the project's
// option on (`ctx.inputs.auto_merge` = { enabled, method, require_review_score? }, service/seed-runs.js), each read
// of pollPrMonitor asks `autoMergeStep` what to do with the card (shared/pr-auto-merge.js autoMergeDecision):
// - green, no review pending → Craftorio merges it itself (the adapter's autoMergeCommand with the project's method,
//   never --admin: branch protection and required reviews stay the platform's); exit 0 → the PR is read again
//   and the step ends as merged; when the repository has the platform's own auto-merge on (the card's
//   `native_auto_merge`) it is requested instead (--auto / merge when the pipeline succeeds) and the run waits;
// - the platform refuses → `refused` with its message on the card; not tried again until the card changes;
// - a red check while the native auto-merge is pending → cancelled (cancelAutoMergeCommand), then a CI fix round
//   (#811 queuePrFix) within MAX_FIX_ROUNDS; a conflict with the base → `conflict`, left to resolve / #402;
// - anything else (CI running, approvals missing, a review score under the bar) → `waiting_checks` with the reason.
// The state rides on the monitor's card (`auto_merge`, every `pr.monitor` event and the step's output).

'use strict';

const { autoMergeDecision } = require('@craftorio/shared/pr-auto-merge');
const { resolvePlatform } = require('@craftorio/shared/platforms');
const { parseTarget } = require('../probes');
const { MAX_FIX_ROUNDS } = require('./pr-fix');

const prAutoMergeMethods = {
  // #422: one read's auto-merge → the step to go to (the PR merged: endPrMonitor's), else null (wait as today)
  async autoMergeStep(step, st, r, card, base, target, t0) {
    const opt = this.ctx.inputs?.auto_merge;
    if (!opt?.enabled || r.state === 'merged' || r.state === 'closed') return null;
    const was = this.prMonitorCard?.auto_merge || null;
    const pending = was?.state === 'requested';
    const d = autoMergeDecision(r, { ...opt, reviewScore: this.ctx.vars?.review_score, nativeAutoMerge: !!r.native_auto_merge, pending });
    if (d.action === 'off') return null;
    if (d.action === 'wait') return this.noteAutoMerge(card, base, { state: pending ? 'requested' : 'waiting_checks', reason: d.reason });
    if (d.action === 'resolve') return this.noteAutoMerge(card, base, { state: 'conflict', reason: `${d.reason}: the conflict is resolved first (resolve / the PR watcher), then the merge` });
    const t = parseTarget(target);
    if (!t) return null;
    const p = resolvePlatform(t.platform);
    if (d.action === 'cancel') return this.cancelAutoMerge(step, card, base, p, t, d.reason);
    // merge: once per card (a refusal, or a native request, is not repeated until the PR changes)
    if (pending || (was?.state === 'refused' && was.seen === this.prMonitorSeen)) return null;
    const native = !!r.native_auto_merge;
    const res = await this.autoMergeCommand(p.autoMergeCommand(t, { method: opt.method, native }));
    if (!res.ok) return this.noteAutoMerge(card, base, { state: 'refused', reason: res.error, seen: this.prMonitorSeen });
    if (native) return this.noteAutoMerge(card, base, { state: 'requested' });
    this.noteAutoMerge(card, base, { state: 'merged' });
    let again;
    try { again = await this.probe({ probe: 'pr_monitor', target, signal: this.abort.signal, stepId: step.id }); } catch { return null; }
    if (again?.state !== 'merged') return null; // the next read finds it merged
    return this.endPrMonitor(step, st, again, this.notePrMonitorRead(again, base), target, t0);
  },

  // #422: a platform command of the auto-merge through the run's machine adapter (simulated: nothing reaches the
  // platform) → { ok, error? }; never throws
  async autoMergeCommand(c) {
    try {
      const out = await this.machine.prCommand({ cli: c.cli, args: c.args });
      if (Number(out?.exit_code) === 0) return { ok: true };
      return { ok: false, error: String(out?.output || `${c.cli} exited with ${out?.exit_code}`).trim().slice(0, 1000) };
    } catch (e) {
      return { ok: false, error: String(e?.message || e).slice(0, 1000) };
    }
  },

  // #422: a red check while the platform's auto-merge was pending: cancel it, then back to the CI fix path (#811)
  async cancelAutoMerge(step, card, base, p, t, reason) {
    const res = await this.autoMergeCommand(p.cancelAutoMergeCommand(t));
    this.noteAutoMerge(card, base, { state: 'cancelled', reason: res.ok ? reason : `${reason}; the cancel failed: ${res.error}` });
    const target = this.prMonitorTarget();
    if (!target || this.prFix || this.prFixAsking) return null;
    const round = (this.prFixRounds || 0) + 1;
    if (round > MAX_FIX_ROUNDS) {
      this.emitEvent('log', { level: 'info', step_id: step.id, message: `Auto-merge cancelled (${reason}); no fix round sent: the run already took ${MAX_FIX_ROUNDS} fix rounds. It keeps waiting for the merge.` });
      return null;
    }
    const requests = (card.requests || []).filter((q) => q?.kind === 'ci_failed');
    const lines = requests.map((q) => `- ${q.body || q.id}${q.url ? ` (${q.url})` : ''}`).join('\n');
    const prompt = `The pull/merge request's checks failed (${reason}), so Craftorio cancelled its pending auto-merge.\n\nFix the failing checks on the branch and push; the merge is requested again once every check passes.${lines ? `\n\n${lines}` : ''}`;
    this.queuePrFix(target, round, { prompt, ids: requests.map((q) => String(q.id)), note: '', by: 'auto-merge', requests });
    return null;
  },

  // #422: the auto-merge state on the monitor's card; a change emits `pr.monitor` with it → null (keep waiting)
  noteAutoMerge(card, base, next) {
    const was = card.auto_merge || {};
    card.auto_merge = next;
    if (was.state !== next.state || was.reason !== next.reason) this.emitEvent('pr.monitor', { ...base, ...card });
    return null;
  },
};

module.exports = {
  prAutoMergeMethods,
};
