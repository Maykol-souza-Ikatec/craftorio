// @ts-check
// What a `wait:` step's probe result means (split from transitions.js, #397, which keeps `pollStep`): the state
// compared with what the agent last saw (`comparedWithLastTurn`: pr_changes news, pr_checks' failure already
// handed over), the action it takes (`probeAction`: poll, re-run, finish with wait.output / infra_output /
// no_trigger_output, or call the agent) and the engine's own re-run of jobs a runner lost (`rerunFailedJobs`).
// transitions.js spreads `waitProbeMethods` into its methods.

'use strict';

const { render } = require('./templates');
const { validateSchema } = require('./outputs');

// #397: the pr_checks states that hand a failure over to the agent (after them, only a change of the PR/MR calls it again)
const CHECK_FAILURES = ['failed', 'runner_failed'];
// A PR/MR with no check yet is polled this long after the agent's last turn, then the agent is called (`wait.grace`; #184: only with a PR trigger, ciRunsOnPrs).
const DEFAULT_WAIT_GRACE = '10m';

const waitProbeMethods = {
  // What pollStep does with the probe's (compared) state → { action: poll | rerun | output | agent, output, finishKey }.
  // `output`: the agent's last output with wait.output / infra_output / no_trigger_output over it, validated.
  // #402: a result with a snapshot goes to the PR watcher (../pr-watcher.js watchPr), which keeps its own memory.
  async probeAction(step, st, r, state, { target = '' } = {}) {
    const w = step.wait;
    const grace = w.grace ?? DEFAULT_WAIT_GRACE;
    let action = 'agent';
    let output = null;
    // the agent's last output with the given fields over it (templates see `probe`: { state, detail })
    let finishKey = null; // #402: the wait.* key the output came from, for the decision log
    const finishWith = (key) => {
      finishKey = key;
      const scope = { ...this.ctx, output: st.output, probe: { state, detail: r.detail || state } };
      const out = { ...st.output, ...Object.fromEntries(Object.entries(w[key]).map(([k, v]) => [k, typeof v === 'string' ? render(v, scope) : v])) };
      const errs = validateSchema(out, step.output_schema);
      if (!errs.length) return out;
      this.emitEvent('log', { level: 'warn', message: `${step.id}: wait.${key} does not match the output schema (${errs.join('; ')}); calling the agent` });
      return null;
    };
    if (r.snapshot) ({ action, output } = await this.watchPr(step, st, r, { target, grace, finishWith }));
    // #397: a check failed while others run (failing): its log is not served yet, wait for the whole CI run
    else if (state === 'pending' || state === 'unchanged' || state === 'failing') action = 'poll';
    else if (state === 'runner_failed') action = await this.rerunFailedJobs(step, st, r);
    else if (state === 'none') ({ action, output } = this.noCheckYet(w, st, grace, finishWith)); // #184
    else if (state === 'passed' && w.output) output = finishWith('output');
    // CI cannot run at all (the Actions quota ran out): no agent turn or fix round helps
    else if (state === 'quota_exhausted' && w.infra_output) output = finishWith('infra_output');
    if (output) action = 'output';
    action = this.afterRestack(st, this.holdForStackParent(step, st, action, r), r, state);
    if (state === 'none' && action === 'agent') r.detail = `${r.detail}, ${grace} after your last turn`;
    // #397: the failure handed over (or re-run: GitHub may still show it failed on the next poll) is the baseline;
    // the agent is called again only when the PR/MR changes
    if (!r.snapshot && ['agent', 'rerun'].includes(action) && w.probe === 'pr_checks' && CHECK_FAILURES.includes(state)) st.probeBaseline = r.fingerprint ?? null;
    return { action, output, finishKey };
  },

  // pr_changes: news = the PR/MR differs from what the agent saw at the end of its last turn
  // #397 pr_checks: news = a failure other than the one last handed over (st.probeBaseline, set by probeAction); any
  // other fingerprint drops the baseline (a re-run or a new commit started), so the next failure is news again
  comparedWithLastTurn(w, st, r) {
    if (w.probe === 'pr_checks' && st.probeBaseline && r.fingerprint !== undefined) {
      if (r.fingerprint !== st.probeBaseline) st.probeBaseline = null;
      else if (CHECK_FAILURES.includes(r.state)) {
        r.detail = `the same failure as the one already handed over, nothing changed since (${r.detail})`;
        return 'unchanged';
      }
      return r.state;
    }
    if (w.probe !== 'pr_changes' || r.fingerprint === undefined || ['merged', 'closed', 'error'].includes(r.state)) return r.state;
    if (st.probeBaseline && r.fingerprint === st.probeBaseline) return 'unchanged';
    r.detail = st.probeBaseline ? `the PR/MR changed since your last turn (${r.detail})` : `the PR/MR could not be compared with your last turn (${r.detail})`;
    return 'changed';
  },

  // #397 pr_checks `runner_failed`: the engine re-runs the failed jobs itself (r.reruns, gh run rerun --failed), once
  // per head commit and step visit → 'rerun' (keep waiting); a second runner failure, or a re-run that cannot start,
  // → 'agent'. A simulated run's machine runs nothing.
  async rerunFailedJobs(step, st, r) {
    const key = r.head || 'head';
    if (st.runnerRerun === key || !r.reruns?.length) {
      r.detail = `${r.detail}; the engine already re-ran the failed jobs once`;
      return 'agent';
    }
    st.runnerRerun = key;
    for (const c of r.reruns) {
      const shown = [c.cli, ...c.args].join(' ');
      const res = await this.machine.prCommand(c);
      this.emitEvent('log', { level: res.exit_code ? 'warn' : 'info', step_id: step.id, message: `${step.id}: ${shown} (runner failure, not the code)${res.exit_code ? `: failed (${String(res.output || '').split('\n')[0]})` : ''}` });
      if (res.exit_code) {
        r.detail = `${r.detail}; the engine could not re-run the failed jobs (${shown}: ${String(res.output || '').split('\n')[0]})`;
        return 'agent';
      }
    }
    r.detail = `${r.detail}; the engine re-ran the failed jobs and keeps waiting`;
    return 'rerun';
  },
};

module.exports = { waitProbeMethods };
