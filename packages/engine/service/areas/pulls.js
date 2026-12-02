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
// #228: the review actions of any GitHub PR, through the runner: a comment, a reply on a thread, resolve / unresolve,
// one review (approve / request changes / comment) with the draft's `github` comments; each answers { ok, error? } and
// a refusal for permission says so in words. The review draft (domains/run/pull-drafts.js) and "send to the agents":
// the draft's `agent` comments as the owner's note of a fix round of the run that opened the PR, waiting in its PR
// monitor (run.prFixFromApp, engine/run/pr-fix.js). A published (or queued) part leaves the draft: a retry posts
// nothing twice; a failed one keeps it.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const github = require('@craftorio/shared/platforms/github');
const projects = require('../../domains/project/projects');
const pullDetail = require('../../domains/run/pull-detail');
const pullDrafts = require('../../domains/run/pull-drafts');
const pullFiles = require('../../domains/run/pull-files');
const runs = require('../../domains/run/runs');
const runPr = require('../../domains/run/run-pr');
const machineActions = require('../../engine/machine-actions');
const { parseTarget } = require('../../engine/probes');
const { clientError } = require('../common');

const REVIEW_EVENTS = { approve: 'APPROVE', request_changes: 'REQUEST_CHANGES', comment: 'COMMENT' };
const RESOLVE_QUERY = 'mutation($thread:ID!){resolveReviewThread(input:{threadId:$thread}){thread{id isResolved}}}';
const UNRESOLVE_QUERY = 'mutation($thread:ID!){unresolveReviewThread(input:{threadId:$thread}){thread{id isResolved}}}';

// a failed write's output → the error, in words (a refusal for permission names it: the detail reader's rule)
function writeError(what, output) {
  const msg = String(output || '').trim().slice(0, 500) || 'gh failed without a message';
  return pullDetail.isAccessDenied(msg) ? `The GitHub account lacks the permission to ${what} on this pull request: ${msg}` : `Could not ${what}: ${msg}`;
}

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

  // #228: a GitHub PR of an existing project → its target ({ host, repo, id }); anything else is the client's error
  function githubTarget(projectId, url) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    const t = parseTarget(url);
    if (!t || t.kind !== 'pr') throw clientError(`${JSON.stringify(String(url ?? ''))} is not a pull/merge request URL.`);
    if (t.platform !== github.short) throw clientError('Review actions from the app are GitHub-only for now.');
    return t;
  }

  // one write through the runner → { ok, error? }; never ok on a failed call
  async function write(what, args) {
    let r;
    try { r = await runner(github.cli, args); } catch (e) { return { ok: false, error: writeError(what, e?.message) }; }
    return Number(r?.exit_code) === 0 ? { ok: true } : { ok: false, error: writeError(what, r?.output || `gh exited with ${r?.exit_code}`) };
  }
  const graphql = (t, query, fields) => ['api', 'graphql', ...github.apiHostArgs({ host: t.host }), '-f', `query=${query}`, ...fields.flatMap((f) => ['-f', f])];

  async function commentPullRequest({ projectId, url, body } = {}) {
    const t = githubTarget(projectId, url);
    if (!String(body || '').trim()) throw clientError('The comment is empty.');
    return write('comment', ['api', ...github.apiHostArgs({ host: t.host }), `repos/${t.repo}/issues/${t.id}/comments`, '-X', 'POST', '-f', `body=${body}`]);
  }

  async function replyPullRequestThread({ projectId, url, threadId, body } = {}) {
    const t = githubTarget(projectId, url);
    if (!threadId || !String(body || '').trim()) throw clientError('A reply needs a thread and a body.');
    return write('reply on this thread', graphql(t, runPr.GH_REPLY, [`thread=${threadId}`, `body=${body}`]));
  }

  async function resolvePullRequestThread({ projectId, url, threadId, resolved = true } = {}) {
    const t = githubTarget(projectId, url);
    if (!threadId) throw clientError('Which thread? threadId is missing.');
    const off = resolved === false;
    return write(off ? 'unresolve this thread' : 'resolve this thread', graphql(t, off ? UNRESOLVE_QUERY : RESOLVE_QUERY, [`thread=${threadId}`]));
  }

  // one review with the draft's `github` comments (a JSON body given with --input, a workspace file removed after)
  async function submitPullRequestReview({ projectId, url, event = 'comment', body = '' } = {}) {
    const t = githubTarget(projectId, url);
    const kind = REVIEW_EVENTS[event || 'comment'];
    if (!kind) throw clientError(`${JSON.stringify(event)} is not a review: approve, request_changes or comment.`);
    const comments = pullDrafts.readDraft(ctx.ws, url).comments.filter((c) => c.to === github.id && c.path && c.line);
    const text = String(body || '').trim();
    // nothing to post (a retry after a published review): no call, and the screen says nothing was published
    if (kind === 'COMMENT' && !comments.length && !text) return { ok: true, nothing: true };
    const file = path.join(ctx.ws.root, 'pulls', `review-${crypto.randomUUID()}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ event: kind, body: text, comments: comments.map((c) => ({ path: c.path, line: c.line, side: 'RIGHT', body: c.body })) }));
    let r;
    try {
      r = await write('submit a review', ['api', ...github.apiHostArgs({ host: t.host }), `repos/${t.repo}/pulls/${t.id}/reviews`, '-X', 'POST', '--input', file]);
    } finally { fs.rmSync(file, { force: true }); }
    // only what was posted leaves the draft (a `github` comment without a line stays, never lost unposted)
    if (r.ok) pullDrafts.removeDraftComments(ctx.ws, url, comments.map((c) => c.id));
    return r;
  }

  function pullRequestDraft({ projectId, url } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    return pullDrafts.readDraft(ctx.ws, url);
  }

  function addPullRequestDraftComment({ projectId, url, comment } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    try { return pullDrafts.addDraftComment(ctx.ws, url, comment || {}); } catch (e) { throw clientError(e.message); }
  }

  function removePullRequestDraftComment({ projectId, url, id } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    return pullDrafts.removeDraftComment(ctx.ws, url, id);
  }

  // the draft's `agent` comments → a fix round of the run that opened the PR (the owner's own note: buildFixRequest)
  async function sendPullRequestDraftToAgents({ projectId, url } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    const opened = runPr.runOfPull(runs.listRuns(ctx.ws.runs), url);
    if (!opened) return { queued: false, error: 'No run opened this pull request: there are no agents to send the comments to.' };
    const run = waitingRun({ runId: opened.runId ?? opened.id });
    if (!run) return { queued: false, error: 'The run that opened this pull request is not waiting in its PR monitor: resume it to send the comments.' };
    const notes = pullDrafts.readDraft(ctx.ws, url).comments.filter((c) => c.to === 'agent');
    if (!notes.length) return { queued: false, error: 'The draft has no comment for the agents.' };
    const note = notes.map((c) => `- ${c.path}${c.line ? `:${c.line}` : ''}: ${c.body}`).join('\n');
    const fix = runPr.buildFixRequest({ note, round: (run.prFixRounds || 0) + 1 });
    const by = await runPr.readLogin({ url }, { reader: reader() }).catch(() => null);
    // the round's record names each comment (kind owner: its text is kept, no thread to reply on)
    const requests = notes.map((c) => ({ id: c.id, kind: 'owner', author: by, file: c.path, line: c.line, body: c.body }));
    // the sent comments leave the draft when the round is queued: now, or past the limit once the owner allows it
    // at the gate (onQueued); refused there, they stay
    const sent = () => pullDrafts.removeDraftComments(ctx.ws, url, notes.map((c) => c.id));
    const out = (await run.prFixFromApp({ prompt: fix.prompt, ids: [], note, by, requests, onQueued: sent })) || {};
    if (out.queued) sent();
    return { queued: !!out.queued, ...(Number.isInteger(out.round) ? { round: out.round } : {}), ...(out.error ? { error: String(out.error) } : {}) };
  }

  return {
    addPullRequestDraftComment,
    closePullRequest,
    commentPullRequest,
    listPullRequests,
    mergePullRequest,
    pullRequestDetail,
    pullRequestDraft,
    pullRequestFiles,
    pullRequestFileViewed,
    removePullRequestDraftComment,
    replyPullRequestThread,
    resolvePullRequestThread,
    sendPullRequestDraftToAgents,
    submitPullRequestReview,
  };
};
