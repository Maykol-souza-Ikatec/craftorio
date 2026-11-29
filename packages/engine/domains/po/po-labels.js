// @ts-check
// #162: the Product Owner's estimates written as `complexity:n` labels when the owner puts its plan on the
// roadmap (service/channels/roadmap.js: roadmap:propose for "Add all", roadmap:save for one group). The Assign
// button only opens the Assign dialog (the owner may still cancel it): it writes no label. Each item may carry
// `estimated: [{ issue, complexity }]` (po-size.js sizeGroup); only the issues the item plans are labelled (not
// the ones roadmap:propose left out), and an issue that already has a complexity label keeps it. A simulated
// answer sends no `estimated` (backlog-po.js apply). A local issue is labelled in the workspace at once
// (local-backlog.js), before the first await, so the caller may leave the rest running; a platform issue gets the
// label with gh/glab (the label created first when the repository lacks it: issues.js ensureLabel) and the synced
// cache is patched. Best effort: a failure is logged and never blocks the roadmap edit. No exec (simulation-only)
// skips the platform calls.

const backlog = require('../backlog/backlog');
const localBacklog = require('../backlog/local-backlog');
const {
  adapterOf,
  cliTarget,
  ensureLabel,
  runCommand,
} = require('../backlog/issues');
const { complexityOf, estimatesOf } = require('./po-size');

const LABEL_COLOR = 'c5def5';
const LABEL_DESCRIPTION = 'Size of the issue (the Product Owner sizes groups with it)';

/** An item's issue numbers (numbers, or issue copies with a `number`). */
const plannedOf = (item) => new Set((Array.isArray(item?.issues) ? item.issues : []).map((i) => Number(i?.number ?? i)));

/**
 * The estimates of the items of `stages` ([{ items: [{ issues, estimated }] }]) for the issues each item plans,
 * one per issue (the first wins), without the numbers of `leftOut`.
 * @param {any[]} stages
 * @param {{ leftOut?: number[] }} [opts]
 */
function estimatesOfStages(stages, { leftOut = [] } = {}) {
  const skip = new Set((leftOut || []).map(Number));
  const list = (stages || []).flatMap((s) => s?.items || []).flatMap((item) => {
    const planned = plannedOf(item);
    return (Array.isArray(item?.estimated) ? item.estimated : []).filter((e) => planned.has(Number(e?.issue)) && !skip.has(Number(e?.issue)));
  });
  // estimatesOf keeps the last of a repeated issue: reversed, the first wins
  return [...estimatesOf(list.reverse())].map(([issue, complexity]) => ({ issue, complexity })).reverse();
}

/**
 * Labels each estimated issue of `stages` with its estimate. `issues`: the Backlog's synced ones; `leftOut`: the
 * numbers the roadmap did not plan; `platform`/`repo`/`exec`: where a platform issue's label goes (no exec:
 * platform issues are skipped). Answers the labelled numbers.
 * @param {{ dir: string, projectId: string, stages: any[], leftOut?: number[], issues?: any[], platform?: string | null,
 *   repo?: string | null, exec?: ((cli: string, args: string[]) => Promise<any>) | null }} opts
 * @returns {Promise<number[]>}
 */
async function labelEstimates({ dir, projectId, stages, leftOut = [], issues = [], platform = null, repo = null, exec = null }) {
  const synced = new Map((issues || []).map((i) => [i.number, i]));
  const local = new Map((localBacklog.readLocalIssues(dir, projectId) || []).map((i) => [i.number, i]));
  const done = [];
  const remote = [];
  for (const { issue, complexity } of estimatesOfStages(stages, { leftOut })) {
    const label = `complexity:${complexity}`;
    if (local.has(issue)) {
      if (complexityOf(local.get(issue)) != null) continue;
      try {
        localBacklog.labelLocalIssue(dir, projectId, issue, label);
        done.push(issue);
      } catch (e) { console.error('complexity label:', projectId, `#${issue}`, e.message); }
    } else if (synced.has(issue) && complexityOf(synced.get(issue)) == null) remote.push({ issue, label });
  }
  const adapter = platform ? adapterOf(platform) : null;
  if (!remote.length || !exec || !adapter || !platform || !repo) return done;
  const target = cliTarget(platform, repo);
  /** @type {string[] | null | undefined} */
  let names;
  for (const { issue, label } of remote) {
    try {
      names = await ensureLabel({ platform, repo, exec, label: { name: label, color: LABEL_COLOR, description: LABEL_DESCRIPTION }, known: names });
      await runCommand(exec, adapter.issueLabelCommand({ target, n: String(issue), label, add: true }));
      backlog.patchCachedIssue(dir, projectId, issue, (i) => ({ ...i, labels: [...(i.labels || []), { name: label, color: null }] }));
      done.push(issue);
    } catch (e) { console.error('complexity label:', projectId, `#${issue}`, e.message); }
  }
  return done;
}

module.exports = {
  estimatesOfStages,
  labelEstimates,
};
