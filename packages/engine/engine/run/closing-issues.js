// @ts-check
// #467: the platform issues a run closes when its work lands (plain functions: the push_base tests run
// runPushBaseStep on a run without the WorkflowRun methods).
//   inputIssueRefs(inputs)  → the issue refs of inputs.issue and inputs.issues (a list, or URLs apart by spaces); the
//       issue_numbers template filter (templates.js) reads them too
//   runClosingIssues({ issues, inputs, vars }, { repo, staysOpen? })  → issue numbers, sorted: the run's issue refs
//       and the inputs' issue URLs (the platform adapters' parseIssueUrl; never a local issue, #207) of the repository
//       `repo` names (origin's URL, or the PR/MR's URL: a `Closes #n` closes #n of that repository only); [] without
//       `repo`, or when the run keeps its issue open (vars.issue_stays_open, revert.yaml: the reverted issue was
//       reopened) or `staysOpen` (the same variable set by the transition being taken, applied after its merge)
//   runOrigin(run)  → origin's URL of the run's repository (the machine adapter's git), '' when there is none
//   mergeClosingIssues(run, staysOpen?)  → runClosingIssues for origin's repository (the local merge, the push)
// Read by the local merge (transitions.js mergeWorktreeLocally → worktree.js mergeLocally's `issues`), the safety
// net after the push (push-base-output.js closeLeftOpenIssues) and the PR/MR description (history-guard.js
// ensureRunPrCloses → pr-closing.js).

'use strict';

const { parseRepoUrl, platformOfUrl } = require('@craftorio/shared/platforms');

/** @param {any} inputs @returns {any[]} */
function inputIssueRefs(inputs) {
  const listed = inputs?.issues;
  return [inputs?.issue, ...(Array.isArray(listed) ? listed : String(listed || '').split(/\s+/))];
}

// host and path compared the way the platforms do (case-insensitive, no port, no `.git`)
/** @param {string} host @param {string} path */
const repoKey = (host, path) => `${String(host).toLowerCase().replace(/:\d+$/, '')}/${String(path).toLowerCase().replace(/\.git$/, '')}`;

/** @param {any} url a repository URL, or a PR/MR URL @returns {string | null} */
function repoOf(url) {
  const target = platformOfUrl(url)?.parseTargetUrl(url);
  if (target) return repoKey(target.host, target.repo);
  const parsed = parseRepoUrl(url);
  return parsed ? repoKey(parsed.host, parsed.path) : null;
}

/** @param {any} ref an issue ref ({ url }) or an issue URL @returns {{ host: string, repo: string, number: number } | null} */
function issueOf(ref) {
  const url = String((ref && typeof ref === 'object' ? ref.url : ref) || '').trim();
  return url ? platformOfUrl(url)?.parseIssueUrl(url) || null : null;
}

/**
 * @param {{ issues?: any, inputs?: any, vars?: any }} run
 * @param {{ repo?: any, staysOpen?: any }} [o]
 * @returns {number[]}
 */
function runClosingIssues({ issues, inputs, vars } = {}, { repo = null, staysOpen = null } = {}) {
  const own = repo ? repoOf(repo) : null;
  if (!own || vars?.issue_stays_open || staysOpen) return [];
  const refs = [...(Array.isArray(issues) ? issues : []), ...inputIssueRefs(inputs)].map(issueOf);
  const numbers = refs.filter((i) => i && i.number > 0 && repoKey(i.host, i.repo) === own).map((i) => Number(i?.number));
  return [...new Set(numbers)].sort((a, b) => a - b);
}

/** @param {any} run @returns {Promise<string>} */
async function runOrigin(run) {
  const repo = run.worktree?.repo;
  if (!repo || typeof run.machine?.git !== 'function') return '';
  return Promise.resolve(run.machine.git(['remote', 'get-url', 'origin'], repo)).then((s) => String(s || '').trim(), () => '');
}

/** @param {any} run @param {any} [staysOpen] @returns {Promise<number[]>} */
const mergeClosingIssues = async (run, staysOpen = null) => runClosingIssues({ issues: run.issues, inputs: run.inputs, vars: run.ctx?.vars }, { repo: await runOrigin(run), staysOpen });

module.exports = {
  inputIssueRefs,
  mergeClosingIssues,
  runClosingIssues,
  runOrigin,
};
