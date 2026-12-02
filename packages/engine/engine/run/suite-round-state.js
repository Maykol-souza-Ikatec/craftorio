// @ts-check
// What a suite round tested and what the next round narrows from (from run/machine-steps.js, #250's
// 800-line cap): `testedTree` (the commit a round tests and whether the worktree was clean, #364,
// one `git status` #737), `lastWholeRound` (the last round that ran the whole suite to the end, #364)
// and `redRoundOf` (a red round's failed files for the next affected round, #234); the round log's name
// (`roundLogName`, #223 / #276's environment reruns).

'use strict';

const { execFileSync } = require('child_process');
const { engineGitEnv, withSafeGit } = require('../engine-git');

// The name of a suite step's round log (logs/<name>.log): suite-<visit> for the `suite` step, else
// <step>-<visit> (an e2e step, #223); an environment rerun adds -env, -env-2… (#276)
function envSuffix(reruns) {
  return reruns ? `-env${reruns > 1 ? `-${reruns}` : ''}` : '';
}

function roundLogName(stepId, visit, reruns) {
  const env = envSuffix(reruns);
  return stepId === 'suite' && !env ? `suite-${visit}` : `${stepId}-${visit}${env}`;
}

// #364: the commit a suite round tests and whether the worktree was clean when it started (no
// uncommitted or untracked change), or { commit: null, clean: false } without a git checkout.
// #737: both from one `git status` (HEAD's commit is its `# branch.oid` line, "(initial)" without one).
function testedTree(dir) {
  if (!dir) return { commit: null, clean: false };
  try {
    const out = execFileSync('git', withSafeGit(['status', '--porcelain=v2', '--branch']), { env: engineGitEnv(), cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] });
    const lines = out.split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean);
    const commit = lines.map((l) => /^# branch\.oid ([0-9a-f]{40,64})$/.exec(l)?.[1]).find(Boolean) || null;
    return { commit, clean: !!commit && lines.every((l) => l.startsWith('#')) };
  } catch {
    return { commit: null, clean: false };
  }
}

// #364: a step's last round that ran the whole suite to the end (not focused, not blocked, not timed
// out, every failure in a known file), so its result stands for the files a focused rerun leaves out
function lastWholeRound(outputs) {
  return (outputs || []).findLast((o) => o && o.scope !== 'files' && (o.status === 'pass' || o.status === 'fail') && !o.timed_out && (o.failures || []).every((f) => f.file)) || null;
}

// #234: a red round with a file list ({ round, commit, failed }) the next affected round narrows from;
// null for a green round, a round without a commit, or one whose failures are not all in known files
// (a runner crash, a timeout)
function redRoundOf(output, round, tested) {
  const failures = output?.failures || [];
  if (output?.status !== 'fail' || output.timed_out || !tested?.commit || !failures.length || !failures.every((f) => f.file)) return null;
  return { round, commit: tested.commit, failed: [...new Set(failures.map((f) => f.file))] };
}

module.exports = {
  envSuffix,
  lastWholeRound,
  redRoundOf,
  roundLogName,
  testedTree,
};
