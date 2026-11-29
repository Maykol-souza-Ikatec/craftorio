// @ts-check
// #162: the Product Owner's estimates written as `complexity:n` labels when the owner puts its plan on the
// roadmap (service/channels/roadmap.js: roadmap:propose for "Add all", roadmap:save for one group). Each item
// may carry `estimated: [{ issue, complexity }]` (po-size.js sizeGroup); an issue that already has a complexity
// label keeps it. A local issue is labelled in the workspace (local-backlog.js); a platform issue gets the label
// with gh/glab and the synced cache is patched, best effort: a failure is logged and never blocks the roadmap edit.
// Simulation-only (or no exec) skips the platform calls.

const backlog = require('../backlog/backlog');
const localBacklog = require('../backlog/local-backlog');
const {
  adapterOf,
  cliTarget,
  runCommand,
} = require('../backlog/issues');
const { complexityOf } = require('./po-size');

/** The estimates of the items of `stages` ([{ items: [{ estimated }] }]), one per issue (the first wins). */
function estimatesOfStages(stages) {
  const out = new Map();
  for (const s of stages || []) {
    for (const item of s?.items || []) {
      for (const e of Array.isArray(item?.estimated) ? item.estimated : []) {
        const issue = Number(e?.issue);
        const complexity = Number(e?.complexity);
        if (Number.isInteger(issue) && Number.isInteger(complexity) && complexity > 0 && !out.has(issue)) out.set(issue, complexity);
      }
    }
  }
  return [...out].map(([issue, complexity]) => ({ issue, complexity }));
}

/**
 * Labels each estimated issue of `stages` with its estimate. `issues`: the Backlog's (local and synced);
 * `platform`/`repo`/`exec`: where a platform issue's label goes (no exec: platform issues are skipped).
 * Answers the labelled numbers.
 * @param {{ dir: string, projectId: string, stages: any[], issues?: any[], platform?: string | null, repo?: string | null,
 *   exec?: ((cli: string, args: string[]) => Promise<any>) | null }} opts
 * @returns {Promise<number[]>}
 */
async function labelEstimates({ dir, projectId, stages, issues = [], platform = null, repo = null, exec = null }) {
  const known = new Map((issues || []).map((i) => [i.number, i]));
  const local = new Set((localBacklog.readLocalIssues(dir, projectId) || []).map((i) => i.number));
  const done = [];
  for (const { issue, complexity } of estimatesOfStages(stages)) {
    const label = `complexity:${complexity}`;
    try {
      if (local.has(issue)) {
        const own = (localBacklog.readLocalIssues(dir, projectId) || []).find((i) => i.number === issue);
        if (complexityOf(own) != null) continue;
        localBacklog.labelLocalIssue(dir, projectId, issue, label);
      } else {
        const synced = known.get(issue);
        if (!synced || complexityOf(synced) != null || !exec || !platform || !repo) continue;
        const target = cliTarget(platform, repo);
        const adapter = adapterOf(platform);
        if (!adapter) continue;
        const command = adapter.issueLabelCommand({ target, n: String(issue), label, add: true });
        await runCommand(exec, command);
        backlog.updateCachedIssue(dir, projectId, { ...synced, labels: [...(synced.labels || []), { name: label, color: null }] });
      }
      done.push(issue);
    } catch (e) { console.error('complexity label:', projectId, `#${issue}`, e.message); }
  }
  return done;
}

module.exports = {
  estimatesOfStages,
  labelEstimates,
};
