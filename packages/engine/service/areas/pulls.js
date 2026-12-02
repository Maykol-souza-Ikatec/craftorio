// Service area: the PRs / MRs screen (#812, channels/pulls.js). The open pull/merge requests of the header's
// project (or of every project), read with gh / glab through run-pr.js listPulls (no LLM), each with the run that
// opened it, and Merge / Close from the list. host.readPrJson stands in for the reads and host.runPrCommand for the
// merge and the close (tests, UI checks); without them the CLIs run. A PR whose live run waits in its PR monitor
// merges and closes through that run (areas/runs.js mergeRunPr / closeRunPr: the run records it); any other one
// through run-pr.js mergePr / closePr, which read it again first and refuse what the card should not have offered.
// The list itself refuses a merge it does not offer (a stack's PR above the bottom one).
// #226: pullRequestDetail reads one PR's detail (any PR: domains/run/pull-detail.js readPullDetail), with the run that
// opened it; a PR the platform cannot read answers { error }.
// #227: pullRequestFiles reads one commit's changes or one large file's whole diff, pullRequestFileViewed keeps the
// owner's viewed marks (domains/run/pull-files.js, in the workspace's pulls/ folder).

const path = require('path');
const projects = require('../../domains/project/projects');
const pullDetail = require('../../domains/run/pull-detail');
const pullFiles = require('../../domains/run/pull-files');
const runs = require('../../domains/run/runs');
const runPr = require('../../domains/run/run-pr');
const machineActions = require('../../engine/machine-actions');
const { clientError } = require('../common');

module.exports = (ctx) => {
  const { host } = ctx;
  const reader = () => host?.readPrJson || undefined;
  // with the host's reader the CLI is not needed (the E2E machine may have no gh)
  const hasCli = () => (host?.readPrJson ? () => true : undefined);
  const runner = (cli, args) => (host?.runPrCommand ? host.runPrCommand(cli, args) : machineActions.real().prCommand({ cli, args }));

  const projectList = (projectId) => projects.listProjects(ctx.ws.projects).filter((p) => !projectId || p.id === projectId);

  // #225: state (open by default), filters and cursor go to the list as they are (the channel's schema checked them);
  // listed() below reads the open state, the one Merge and Close act on. The counts per state are read only when a
  // state is asked (the Preview's tabs): the default tab, the Home and the menu's count do not show them
  async function listPullRequests({ projectId, state, filters, cursor } = {}) {
    const list = projectList(projectId);
    const answer = await runPr.listPulls(list, {
      reader: reader(), runs: runs.listRuns(ctx.ws.runs), hasCli: hasCli(),
      state: state || 'open', filters: filters || {}, cursor: cursor || null, withCounts: !!state,
    });
    return { projects: answer.map((p, i) => ({ ...p, name: list[i]?.name || p.projectId })) };
  }

  // #226: one PR of the project → the detail (body, labels, reviewers, run, fixRounds, timeline) or { error }
  async function pullRequestDetail({ projectId, url } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    return pullDetail.readPullDetail({ url, runs: runs.listRuns(ctx.ws.runs), runsDir: ctx.ws.runs, viewed: viewedOf(url) }, { reader: reader() });
  }

  // #227: the owner's viewed marks per PR and file (the workspace's pulls/viewed.json)
  const viewedFile = () => path.join(ctx.ws.pulls, 'viewed.json');
  const viewedOf = (url) => pullFiles.readViewed(viewedFile(), url);

  // #227: one commit's files and diffs (commit), or one file's whole diff (path) → { files, diffs } or { error }
  async function pullRequestFiles({ projectId, url, commit, path: file } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    return pullDetail.readPullDetailFiles({
      url, commit: commit || null, path: file || null, runs: runs.listRuns(ctx.ws.runs), runsDir: ctx.ws.runs, viewed: viewedOf(url),
    }, { reader: reader() });
  }

  // #227: marks (viewed true) or clears a PR's file as viewed by the owner → { ok, viewed }
  async function pullRequestFileViewed({ projectId, url, path: file, viewed } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    return { ok: true, viewed: pullFiles.setViewed(viewedFile(), url, file, !!viewed) };
  }

  // the listed PR `url` of a project (read again: the screen's list may be old) → its entry
  async function listed(projectId, url) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    const [project] = (await listPullRequests({ projectId })).projects;
    if (project.error) throw clientError(`The pull requests of ${project.name} cannot be read: ${project.error}`);
    const entry = Object.values(project.groups).flat().find((p) => p.url === url);
    if (!entry) throw clientError(`${url} is not an open pull request of ${project.name}.`);
    return entry;
  }

  // the live run waiting in this PR's monitor, if any
  const waitingRun = (entry) => {
    const run = entry.runId ? ctx.liveRun?.(entry.runId) : null;
    return run?.prMonitorTarget?.() ? run : null;
  };

  async function mergePullRequest({ projectId, url, admin = false } = {}) {
    const entry = await listed(projectId, url);
    if (waitingRun(entry)) return ctx.mergeRunPr({ runId: entry.runId, admin: !!admin });
    const o = entry.mergeOptions || {};
    if (!(admin ? o.bypass : o.merge)) {
      const above = Number(entry.stack?.position) > 1;
      return { merged: false, blockers: o.blockers || [], error: above ? 'stacked: merge the pull requests below it first' : `blocked: ${(o.blockers || []).join(', ') || 'not mergeable'}` };
    }
    const rights = await runPr.readMergeRights({ url }, { reader: reader() });
    // the project's setting, as from a run (areas/runs.js mergeRunPr), except when a listed PR is stacked on this one
    // (#807: its base is this branch, deleting it would close that PR)
    const stackedOn = Number(entry.stack?.size) > Number(entry.stack?.position);
    const deleteBranch = projectList(projectId)[0]?.deleteBranchAfterMerge === true && !stackedOn;
    const r = await runPr.mergePr({ url }, { admin: !!admin, ...rights, deleteBranch, reader: reader(), run: runner });
    return { merged: !!r.merged, ...(r.commit ? { commit: r.commit } : {}), ...(r.error ? { error: r.error } : {}), ...(r.blockers ? { blockers: r.blockers } : {}) };
  }

  async function closePullRequest({ projectId, url } = {}) {
    const entry = await listed(projectId, url);
    if (waitingRun(entry)) return ctx.closeRunPr({ runId: entry.runId });
    if (!entry.mergeOptions?.close) return { closed: false, error: 'the pull request cannot be closed from the app' };
    const r = await runPr.closePr({ url }, { run: runner });
    return { closed: !!r.closed, ...(r.error ? { error: r.error } : {}) };
  }

  return {
    closePullRequest,
    listPullRequests,
    mergePullRequest,
    pullRequestDetail,
    pullRequestFiles,
    pullRequestFileViewed,
  };
};
