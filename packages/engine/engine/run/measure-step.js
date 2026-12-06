// @ts-check
// `type: measure` (#281): the Perf workflow's baseline and after measures, with no agent and no model call.
// The rendered `command` runs `runs` times (default 5, each within `timeout`, default 10 min; the processes it
// leaves are swept once after the runs, outside the timing) in the run's checkout, or on the base with
// `checkout: base` (a template: suiteBase, the baseline), one log each under logs/measure-<step>-<visit>-<i>.log. Each run
// gives the numbers of the JSON line it printed (engine/measure-step.js parseMeasure), or its wall time
// (`wall_ms`) when it printed none; every measure is summarized (median, spread). With `compare` (a template
// of the baseline's output, e.g. "{{ steps.baseline.output | to_json }}") the step gates the medians on
// `target` (a gain in percent; empty: any gain beyond the noise) with compareMeasures and renders the
// before/after table; without it, it records the baseline and passes. A simulated run runs nothing.

'use strict';

const fs = require('fs');
const path = require('path');
const capabilities = require('../capabilities');
const { childEnv } = require('../child-env');
const {
  compareMeasures,
  measureTable,
  parseMeasure,
  parseTarget,
  summarize,
} = require('../measure-step');
const { runCommand } = require('../suite-step');
const { parseDuration, parseRequests } = require('./load');
const { render } = require('./templates');

const DEFAULT_RUNS = 5;
// each run's limit when the step sets no `timeout` (as check-step.js)
const DEFAULT_TIMEOUT_MS = 10 * 60e3;

// the baseline's output from the rendered `compare` (JSON), or null
const baselineOf = (text) => {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && value.measures ? value : null;
  } catch { return null; }
};

const methods = {
  // Output: { kind: 'measure', status: pass | fail | blocked, round, command, runs, dir, measures, gain_pct,
  // regressions, table, message, reason? } (measures: { <name>: { n, median, min, max, spread } }).
  async runMeasureStep(step, st) {
    const [command, runsText, compareText, targetText, checkoutText] = [step.command, step.runs, step.compare, step.target, step.checkout].map((v) => (v == null ? '' : render(String(v), this.ctx).trim()));
    const runs = parseRequests(runsText) || DEFAULT_RUNS;
    const base = { kind: 'measure', round: st.visits, command, runs, measures: {}, gain_pct: null, regressions: [], table: '' };
    const finish = (output) => {
      this.emitEvent('log', { level: output.status === 'pass' ? 'info' : 'warn', kind: 'measure', step_id: step.id, status: output.status, message: `${step.id}: ${output.message.split('\n')[0]}` });
      return output;
    };
    if (this.machine?.simulated) return finish({ ...base, status: 'pass', simulated: true, message: 'Measure skipped: a simulated run.' });
    const blocked = (reason) => finish({ ...base, status: 'blocked', reason, message: `Measure blocked: ${reason}.` });
    if (!command) return blocked('the step has no measure command');
    // checked before anything runs: the baseline catches a bad target before the agents' turns (#281 review)
    const target = parseTarget(targetText);
    if (target.error) return blocked(target.error);
    if (checkoutText && !['base', 'run'].includes(checkoutText)) return blocked(`checkout "${checkoutText}" is neither base nor run`);
    const checkout = checkoutText === 'base' ? await this.suiteBase() : null;
    if (checkoutText === 'base' && !checkout) return blocked('the base checkout could not be prepared');
    const dir = checkout?.dir || this.ctx.worktree_dir;
    if (!dir || !fs.existsSync(dir)) return blocked('the run has no checkout');
    // without a timeout runCommand's timer would fire at once (#281 review)
    const timeoutText = step.timeout == null ? '' : render(String(step.timeout), this.ctx).trim();
    const timeoutMs = timeoutText ? parseDuration(timeoutText, DEFAULT_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
    const env = { ...childEnv(process.env, { passthrough: this.envPassthrough() }), ...capabilities.AGENT_ENV, ...(this.buildEnv || {}), ...(checkout?.env || {}) };
    let samples;
    try {
      samples = await this.measureSamples({ step, st, command, runs, dir, env, timeoutMs });
    } finally {
      // swept once after the runs, not inside each one: the sweep would add its own time to wall_ms
      if (this.worktree?.dir) await this.stopProcessesIn(dir, `measure ${step.id}`);
    }
    if (samples.error) return blocked(samples.error);
    const measures = Object.fromEntries(Object.entries(samples.values || {}).map(([name, values]) => [name, summarize(values)]));
    const recorded = { ...base, dir, measures };
    if (!compareText) return finish({ ...recorded, status: 'pass', message: `Baseline: ${Object.entries(measures).map(([n, s]) => `${n} median ${s.median} (spread ${s.spread})`).join(', ')} over ${runs} run(s).` });
    const before = baselineOf(compareText);
    if (!before) return blocked('the baseline to compare with has no measures');
    const comparison = compareMeasures(before.measures, measures, { target_pct: target.value });
    const table = measureTable(comparison);
    const goal = comparison.target_pct == null ? 'a gain beyond the noise' : `the target of ${comparison.target_pct} %`;
    const verdict = comparison.status === 'pass' ? `${comparison.metric} is ${comparison.gain_pct.toFixed(1)} % lower: meets ${goal}`
      : `${comparison.metric} is ${comparison.gain_pct.toFixed(1)} % lower: ${comparison.regressions.length ? `regressions in ${comparison.regressions.join(', ')}` : `misses ${goal}`}`;
    // the table is its own field (the gate and the review show it once)
    return finish({ ...recorded, status: comparison.status, metric: comparison.metric, target_pct: comparison.target_pct, gain_pct: comparison.gain_pct, regressions: comparison.regressions, table, message: `${verdict}.` });
  },

  // The command run `runs` times → { values: { <name>: number[] } } or { error }
  async measureSamples({ step, st, command, runs, dir, env, timeoutMs }) {
    /** @type {Record<string, number[]>} */
    const values = {};
    fs.mkdirSync(path.join(this.runDir, 'logs'), { recursive: true });
    for (let i = 1; i <= runs; i++) {
      const logFile = path.join(this.runDir, 'logs', `measure-${step.id}-${st.visits}-${i}.log`);
      this.emitEvent('step.log', { step_id: step.id, path: `logs/${path.basename(logFile)}`, command });
      const started = process.hrtime.bigint();
      const result = await runCommand({ command, cwd: dir, env, timeoutMs, signal: this.abort.signal, logFile, onSpawn: null, sweep: false });
      const wall = Number(process.hrtime.bigint() - started) / 1e6;
      if (result.timedOut) return { error: `run ${i} of \`${command}\` timed out` };
      if (result.code !== 0) return { error: `run ${i} of \`${command}\` exited with ${result.code ?? result.error} (logs/${path.basename(logFile)})` };
      const printed = parseMeasure(fs.readFileSync(logFile, 'utf8'));
      const numbers = Object.keys(printed).length ? printed : { wall_ms: Math.round(wall) };
      for (const [name, v] of Object.entries(numbers)) (values[name] ||= []).push(v);
    }
    return { values };
  },
};

module.exports = { methods };
