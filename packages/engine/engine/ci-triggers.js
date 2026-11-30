// @ts-check
// #184: what a repository's CI runs on, read from its triggers, never from words in its files (a comment or a
// `${{ github.event.pull_request… }}` expression names pull requests without running on them).
// - runsOnPullRequests(folder, { branch }): whether a pull/merge request of the run's branch gets a check:
//   a GitHub workflow (.github/workflows/*.yml|yaml) whose `on:` has pull_request, pull_request_target, or a push
//   whose branch filter matches the branch (no filter: every branch; `!` patterns and branches-ignore exclude;
//   tags only: no branch); a .gitlab-ci.yml whose workflow or job rules test merge_request_event, or a job
//   whose `only:` lists merge_requests. Without a branch (the Ways of working profile), a push counts when its
//   filter names a branch other than main / master. A CI file that is not valid YAML counts as running on
//   pull requests (the engine keeps waiting for checks rather than skip one).
// - ciKindOf(folder, { branch }): none (no CI file), release (CI files, none on pull/merge requests) or
//   pr+release; the profile's `ci` (service/areas/workflow-interview.js ciOf) and a project's run default
//   (domains/project/project-run-defaults.js).
// - ciTriggerMethods.ciRunsOnPrs / noCheckYet: the engine's `ci` step asks them before its grace (run/transitions.js pollStep).

'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { globMatcher } = require('@craftorio/shared/globs');
const { parseDuration } = require('./run/load');

const PR_EVENTS = ['pull_request', 'pull_request_target'];
// a push filter naming only these runs on the base, not on a run's branch (no branch given)
const BASE_BRANCHES = ['main', 'master'];
const INVALID = Symbol('invalid');

const readText = (/** @type {string} */ file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const list = (/** @type {any} */ v) => (v == null ? [] : Array.isArray(v) ? v : [v]).map(String);

/** @param {string} text @returns {any} the YAML document, null when empty, INVALID when unparseable */
function load(text) {
  try { return yaml.load(text) ?? null; } catch { return INVALID; }
}

// a GitHub branch filter pattern, anchored at the start (globMatcher matches a slash-less pattern at any depth)
const branchMatch = (/** @type {string} */ pattern, /** @type {string} */ branch) => globMatcher(`/${pattern}`).test(branch);

// GitHub's rule: the patterns in order, `!` excludes what the earlier ones included
function branchesInclude(/** @type {string[]} */ patterns, /** @type {string} */ branch) {
  let hit = false;
  for (const p of patterns) {
    if (p.startsWith('!')) { if (hit && branchMatch(p.slice(1), branch)) hit = false; } else if (!hit && branchMatch(p, branch)) hit = true;
  }
  return hit;
}

// whether a workflow's push trigger runs on the branch (no branch: on some branch other than the base)
function pushRuns(/** @type {any} */ push, /** @type {string} */ branch) {
  if (!push || typeof push !== 'object') return true; // `on: push` / `push:` with nothing: every branch
  const branches = list(push.branches);
  const ignore = list(push['branches-ignore']);
  if (!branches.length && !ignore.length) return !push.tags && !push['tags-ignore'];
  if (branch) return branches.length ? branchesInclude(branches, branch) : !ignore.some((p) => branchMatch(p, branch));
  return ignore.length > 0 || branches.some((p) => !p.startsWith('!') && !BASE_BRANCHES.includes(p));
}

// a GitHub workflow document → whether it runs on the branch's pull request
function githubRunsOnPr(/** @type {any} */ doc, /** @type {string} */ branch) {
  if (!doc || typeof doc !== 'object') return false;
  // YAML 1.1 readers take `on` for true
  const on = doc.on ?? doc['true'];
  const events = typeof on === 'string' ? { [on]: null } : Array.isArray(on) ? Object.fromEntries(on.map((e) => [String(e), null])) : on && typeof on === 'object' ? on : {};
  if (PR_EVENTS.some((e) => e in events)) return true;
  return 'push' in events && pushRuns(events.push, branch);
}

const mrRule = (/** @type {any} */ rules) => Array.isArray(rules) && rules.some((r) => /merge_request_event/.test(String(r?.if || '')));
const mrOnly = (/** @type {any} */ only) => list(Array.isArray(only) || typeof only === 'string' ? only : only?.refs).includes('merge_requests');

// a .gitlab-ci.yml document → whether a merge request gets a pipeline
function gitlabRunsOnMr(/** @type {any} */ doc) {
  if (!doc || typeof doc !== 'object') return false;
  if (mrRule(doc.workflow?.rules)) return true;
  return Object.values(doc).some((job) => job && typeof job === 'object' && (mrRule(job.rules) || mrOnly(job.only)));
}

// the CI files of the folder: [{ kind: 'github' | 'gitlab', doc }]
function ciFiles(/** @type {string} */ folder) {
  const out = [];
  const gitlab = readText(path.join(folder, '.gitlab-ci.yml'));
  if (gitlab) out.push({ kind: 'gitlab', doc: load(gitlab) });
  const dir = path.join(folder, '.github', 'workflows');
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => /\.ya?ml$/i.test(f)).sort(); } catch { /* no GitHub workflows */ }
  for (const f of names) out.push({ kind: 'github', doc: load(readText(path.join(dir, f))) });
  return out;
}

const onPr = (/** @type {{ kind: string, doc: any }[]} */ files, /** @type {string} */ branch) =>
  files.some(({ kind, doc }) => doc === INVALID || (kind === 'gitlab' ? gitlabRunsOnMr(doc) : githubRunsOnPr(doc, branch)));

/** @param {string} folder @param {{ branch?: string }} [opts] */
function runsOnPullRequests(folder, { branch = '' } = {}) {
  return onPr(ciFiles(folder), branch);
}

/** @param {string} folder @param {{ branch?: string }} [opts] @returns {'none' | 'release' | 'pr+release'} */
function ciKindOf(folder, { branch = '' } = {}) {
  const files = folder ? ciFiles(folder) : [];
  if (!files.length) return 'none';
  return onPr(files, branch) ? 'pr+release' : 'release';
}

// The run's method (mixed into run/transitions.js methods, `this` the run): whether its worktree has a CI trigger
// for its PR/MR on its branch, read once per visit (st.ciOnPrs) through the machine adapter (a simulated run: yes,
// its probes are scripted); no worktree or a read that fails: yes (the grace stays).
const ciTriggerMethods = {
  /** @this {any} @param {any} st @returns {boolean} */
  ciRunsOnPrs(st) {
    if (st.ciOnPrs !== undefined) return st.ciOnPrs;
    const dir = this.ctx?.worktree_dir || this.worktree?.workDir;
    const read = this.machine?.ciRunsOnPrs || runsOnPullRequests;
    try { st.ciOnPrs = dir ? read(dir, { branch: this.ctx?.run_branch || this.worktree?.branch || '' }) !== false : true; } catch { st.ciOnPrs = true; }
    return st.ciOnPrs;
  },
  // pollStep's `none` state (no check on the head commit yet): with no PR trigger, wait.no_trigger_output at once
  // (no check can come); else polled until `grace` has passed since the agent's last turn, then the agent.
  /** @this {any} @param {any} w @param {any} st @param {string} grace @param {(key: string) => any} finishWith */
  noCheckYet(w, st, grace, finishWith) {
    if (w.no_trigger_output && !this.ciRunsOnPrs(st)) return { action: 'agent', output: finishWith('no_trigger_output') };
    return { action: Date.now() - (st.lastAgentAt || 0) < parseDuration(grace, 600000) ? 'poll' : 'agent', output: null };
  },
};

module.exports = {
  ciKindOf,
  ciTriggerMethods,
  runsOnPullRequests,
};
