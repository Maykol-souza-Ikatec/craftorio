// @ts-check
// The output of a Local run's push_main (`type: push_base`, run/machine-steps.js runPushBaseStep, #861), plain
// functions (not WorkflowRun methods: the push_base tests run runPushBaseStep on a run without them):
// - keepsMergeLocal(step, ctx): `push` on the step (a template) says "no": the local base stays unpushed, the run
//   ends merged and the owner pushes it when they want (feature.yaml push_after_merge);
// - keptLocal(run, step, output): records that choice (ctx.local_push, an action.executed and an info log);
// - pushOutput(r, base, rebasedOnto, out): the step's output from pushBase's result `r` (domains/local/local-push.js):
//   pushed, summary (with the commands to run by hand, #861), reason, rejected; #370 `rebased_onto` and "<base> had
//   moved: rebased onto <sha> and pushed" once the push after a rejection lands;
// - pushRejected(run, wt, output) (#370): origin/<base> moved, the push was rejected: the local base goes back on the
//   fetched origin/<base> (the machine adapter's rewindBase → base-update.js rewindToOrigin) and the output gets
//   `moved` + `onto` (push_main goes to resolve_merge), or `failed` when it cannot go back.
'use strict';

const { render } = require('./templates');

/** @param {any} step @param {any} ctx */
const keepsMergeLocal = (step, ctx) => step.push !== undefined && /^(no|false|off)$/i.test(render(String(step.push), ctx).trim());

/** @param {any} run @param {any} step @param {any} output */
function keptLocal(run, step, output) {
  run.ctx.local_push = { pushed: false, target: null, how: null, reason: output.reason };
  run.emitEvent('action.executed', { command: 'push: local base', skipped: true, output: output.summary });
  run.emitEvent('log', { level: 'info', kind: 'push_base', step_id: step.id, message: output.summary });
  return output;
}

/**
 * @param {any} r pushBase's result
 * @param {string} base
 * @param {string|null} rebasedOnto the commit an earlier rejected push put the local base back on
 * @param {(pushed: boolean, summary: string, extra?: object) => any} out the step's output maker
 */
function pushOutput(r, base, rebasedOnto, out) {
  const n = (r.commits || []).length;
  const where = r.target ? ` to ${r.target}` : '';
  const pushedSaid = `${r.how === 'fast-forward' ? 'Fast-forwarded' : 'Pushed'} ${n} commit${n === 1 ? '' : 's'} of ${base}${where}.`;
  const landed = rebasedOnto ? `${base} had moved: rebased onto ${rebasedOnto.slice(0, 8)} and pushed. ${pushedSaid}` : pushedSaid;
  const said = r.noRemote ? 'Merged locally, this project has no remote.' : r.pushed ? landed
    : r.reason || (n ? `Nothing pushed${where}.` : `Nothing to push: origin/${base} already has the local ${base}.`);
  const commands = r.commands || [];
  // the run's summary carries the commands once; the reason stays short (the chat shows each log line apart)
  const summary = commands.length ? `${said}\nTo bring the commits over:\n${commands.join('\n')}` : said;
  const reason = r.noRemote ? said : r.reason || said;
  return out(!!r.pushed, summary, { target: r.target || null, how: r.how || null, reason, commands, rejected: !!r.rejected, issues: r.issues || [], ...(r.pushed && rebasedOnto ? { rebased_onto: rebasedOnto } : {}) });
}

/** @param {any} run @param {{ repo: string, base: string }} wt @param {any} output */
async function pushRejected(run, wt, output) {
  const rw = await run.machine.rewindBase({ repo: wt.repo, base: wt.base, branch: run.ctx.local_merge.branch });
  if (rw.ok) {
    const summary = `origin/${wt.base} moved during the run: the push was rejected. The local ${wt.base} is back on origin/${wt.base} (${rw.onto.slice(0, 8)}): the run's branch is rebased onto it, merged and pushed again.`;
    return { ...output, summary, reason: summary, cause: 'moved', moved: true, onto: rw.onto };
  }
  const summary = `origin/${wt.base} moved during the run: the push was rejected, and the local ${wt.base} could not be put back on it: ${rw.reason} Push it from the Backlog (Update and push).`;
  return { ...output, summary, reason: summary, cause: 'moved', moved: false, failed: true };
}

module.exports = {
  keepsMergeLocal,
  keptLocal,
  pushOutput,
  pushRejected,
};
