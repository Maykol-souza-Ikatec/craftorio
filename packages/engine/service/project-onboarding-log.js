// @ts-check
// #140: the onboarding's analysis log (areas/project-onboarding.js), one per onboarding, <projectsDir>/onboarding/<id>.log
// (with the project's data, never in the clone; emptied by start), the state's `logPath`, followed read-only by the
// wizard's step 3 terminal (onboarding:log-tail, logTail): one line per event, `[ISO time] text`: each job's start and
// end (its name as the phases list says it, onboarding.job_<id>; the end with its time and cost, "free", "$0.42" or
// "cost not known", or "failed" with the error), the commands (the clone job's own, reported by projects.js
// startClone's onStep: `$ git clone <url> <folder>` or the copy of a plain folder; the facts' `$ git log …` with
// architecture-facts.js LOG_ARGS) and the Oracle turns' tool calls in words, each with its phase (shared
// tool-labels.js stepLabel, never a raw mcp__ id). Every line goes through
// redact-baseline.js (no token is written). A write that fails never fails the onboarding: the log only tells what
// happened. createOnboardingLog({ projectsDir, jobOf, change }): jobOf(id, name) → the job's current state (its
// startedAt); change(id, patch, jobPatch) the onboarding's own state change (endJob).

const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const ToolLabels = require('@craftorio/shared/tool-labels');
const { redactBaseline } = require('../engine/redact-baseline');
const { LOG_ARGS } = require('../domains/project/architecture-facts');

// a job's time ("40ms", "1.2s", m:ss from a minute)
const tookText = (ms) => {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  if (n < 1000) return `${n}ms`;
  if (n < 60000) return `${(n / 1000).toFixed(1)}s`;
  return `${Math.floor(n / 60000)}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')}`;
};
// the jobs that never call a model (the clone, git's facts)
const FREE_JOBS = ['clone', 'facts'];
// its cost: "free" when no model was paid (simulated, $0, a job without a model), "$0.42", else "cost not known"
// (a paid turn whose result gave no cost: the wizard's row says "—" too)
function costText(job, name) {
  if (job?.simulated || job?.costUsd === 0 || FREE_JOBS.includes(name)) return 'free';
  return Number.isFinite(job?.costUsd) && job.costUsd > 0 ? `$${job.costUsd.toFixed(2)}` : 'cost not known';
}
// its name as the wizard's phases list says it
const phaseName = (id) => I18n.t(`onboarding.job_${id}`);
// a project's analysis log, with its data (project-remove.js removes it with the project)
const onboardingLogPath = (projectsDir, id) => path.join(projectsDir, 'onboarding', `${path.basename(String(id))}.log`);

function createOnboardingLog({ projectsDir, jobOf, change }) {
  const logPathOf = (id) => onboardingLogPath(projectsDir, id);
  function logLine(id, text) {
    const at = new Date().toISOString();
    const lines = String(text).split(/\r?\n/).filter((l) => l.trim()).map((l) => redactBaseline(`[${at}] ${l}`));
    if (!lines.length) return;
    try {
      fs.mkdirSync(path.dirname(logPathOf(id)), { recursive: true });
      fs.appendFileSync(logPathOf(id), `${lines.join('\n')}\n`);
    } catch { /* the log only */ }
  }
  const resetLog = (id) => { try { fs.rmSync(logPathOf(id), { force: true }); } catch { /* the log only */ } };
  // an Oracle turn's item: its tool calls in words (never a raw mcp__ id), with its phase (the profile's and the
  // map's turns run side by side)
  const toolLine = (id, name) => (it) => { if (it?.kind === 'tool_call') logLine(id, `  · ${phaseName(name)}: ${ToolLabels.stepLabel(it)}`); };
  // a job's clock: startedAt when it starts, endedAt and durationMs when it ends (from its startedAt)
  const started = () => ({ startedAt: new Date().toISOString() });
  function ended(id, name) {
    const at = Date.parse(jobOf(id, name)?.startedAt);
    const now = Date.now();
    return { endedAt: new Date(now).toISOString(), durationMs: Number.isFinite(at) ? Math.max(0, now - at) : 0 };
  }
  // a job's end line: its time and cost, or that it failed and why
  function endLine(id, name, job) {
    const took = tookText(job.durationMs);
    if (job.status === 'failed') logLine(id, `✗ ${phaseName(name)} failed after ${took}: ${job.error || job.reason || 'no reason was given.'}`);
    else logLine(id, `✓ ${phaseName(name)} done in ${took} · ${costText(job, name)}`);
  }
  // a job ended: its state (with its clock; `patch` on the onboarding's state) and its end line
  function endJob(id, name, job, patch = {}) {
    const value = { ...job, ...ended(id, name) };
    change(id, patch, { [name]: value });
    endLine(id, name, value);
  }
  // a job started: its line and its command (the facts read the history with architecture-facts.js's own options)
  function startLine(id, name) {
    logLine(id, `▶ ${phaseName(name)} started`);
    if (name === 'facts') logLine(id, `$ git log <default branch> ${LOG_ARGS.join(' ')}`);
  }
  // the clone job's steps as projects.js runs them (its `$ git clone <url> <folder>`, or the copy of a plain
  // folder), held until the clone's start line: a new project's clone may run them before start resets its log
  // (its id is only known once it is created); holdClone(id) before a clone run again (retry)
  const open = new Set();
  const held = new Map();
  function cloneStep(id, text) {
    if (open.has(id)) logLine(id, text);
    else held.set(id, [...(held.get(id) || []), text]);
  }
  const holdClone = (id) => open.delete(id);
  // the clone started: its line, then what it ran meanwhile
  function cloneStarted(id) {
    const early = held.get(id) || [];
    held.delete(id);
    open.add(id);
    startLine(id, 'clone');
    for (const text of early) logLine(id, text);
  }
  // the profile's free part read, the rest waiting for the analysis
  const waitLine = (id, name) => logLine(id, `✓ ${phaseName(name)}: git's part read in ${tookText(ended(id, name).durationMs)} · free; the rest waits for the analysis`);
  return {
    cloneStarted,
    cloneStep,
    endJob,
    holdClone,
    logLine,
    logPathOf,
    resetLog,
    startLine,
    started,
    toolLine,
    waitLine,
  };
}

module.exports = {
  costText,
  createOnboardingLog,
  onboardingLogPath,
  phaseName,
  tookText,
};
