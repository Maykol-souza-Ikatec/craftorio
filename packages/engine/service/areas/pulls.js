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
// #229: the detail's checks read their failed logs through the runner. rerunPullRequestCheck reruns the failed jobs of
// a check's workflow run (`gh run rerun <run> --failed`) and answers the checks read again; startPullRequestFixRun
// ("Open a fix run", a PR no run opened) starts the project's workflow for fixes through the normal start
// (ctx.startWorkflowRun: concurrency, budgets, gates) on the PR's branch (base_branch), the failed check's log as its
// task, in Remote mode (Fork + PR when the project works so): the fix comes back as a pull request on that branch,
// never merged by the run, never the Local mode (it merges and pushes by itself). Assumption: the bundled Fix workflow
// has no input to commit on an existing branch, so the PR's branch is the fix's base. A fork's PR and one that is not
// open are refused (the branch is not, or may no longer be, in the repository). Checks sharing a name act on the
// failed ones: each one's workflow run rerun, one fix run with every log.
// #230: the same actions on a GitLab merge request through glab (the adapter's commands): a note, a note in a
// discussion, resolve / unresolve the discussion, approve (+ the body as a note), the draft's `gitlab` comments as diff
// discussions; "request changes" does not exist there and is said, never faked. The checks are the MR's pipeline jobs:
// Rerun retries each failed job of that name (`glab api …/jobs/<id>/retry`), a fix run starts on the MR's source
// branch with the job's trace as its log; a fork's MR and one not open are refused the same way.
// #317: a review GitHub refuses (approving or requesting changes on one's own PR: HTTP 422 and a JSON body) answers a
// sentence and a code the screen words (domains/run/review-refusal.js), the raw answer as `details`.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const DefaultWorkflow = require('@craftorio/shared/default-workflow');
const github = require('@craftorio/shared/platforms/github');
const gitlab = require('@craftorio/shared/platforms/gitlab');
const { resolvePlatform } = require('@craftorio/shared/platforms');
const projects = require('../../domains/project/projects');
const pullDetail = require('../../domains/run/pull-detail');
const pullDrafts = require('../../domains/run/pull-drafts');
const pullFiles = require('../../domains/run/pull-files');
const { reviewRefusal } = require('../../domains/run/review-refusal');
const runs = require('../../domains/run/runs');
const runPr = require('../../domains/run/run-pr');
const machineActions = require('../../engine/machine-actions');
const prReview = require('../../engine/pr-review');
const { parseTarget } = require('../../engine/probes');
const simulation = require('../../engine/simulation');
const { clientError } = require('../common');
const {
  projectListing,
  withProjectDefaults,
} = require('../seed-runs');

const { REVIEW_EVENTS } = prReview;
const RESOLVE_QUERY = 'mutation($thread:ID!){resolveReviewThread(input:{threadId:$thread}){thread{id isResolved}}}';
const UNRESOLVE_QUERY = 'mutation($thread:ID!){unresolveReviewThread(input:{threadId:$thread}){thread{id isResolved}}}';

// #229: a fix run's task: the failed check (each one of that name: a matrix in two workflows), its links and log excerpts
// (#230 `noun`: merge request on GitLab)
function fixTask(checks, url, head, noun = 'pull request') {
  const one = (c) => [
    c.url ? `The check: ${c.url}` : null,
    c.log ? `The end of its failed log:\n\n\`\`\`\n${c.log}\n\`\`\`` : 'Its failed log could not be read (or the check is running again): open the check\'s page above.',
  ];
  return [`Fix the failed check "${checks[0].name}" of the ${noun} ${url} (branch ${head}).`, ...checks.flatMap(one)].filter(Boolean).join('\n\n');
}

// a failed write's output → the error, in words (a refusal for permission names it: the detail reader's rule), with
// the platform's words (p: its adapter)
function writeError(p, what, output) {
  const msg = String(output || '').trim().slice(0, 500) || `${p.cli} failed without a message`;
  return pullDetail.isAccessDenied(msg) ? `The ${p.label} account lacks the permission to ${what} on this ${p.request.noun}: ${msg}` : `Could not ${what}: ${msg}`;
}

// #317: a refused review → { ok: false, error, code?, reason?, details }: GitHub's refusal in a sentence
// (review-refusal.js: code own_approve | own_request_changes | refused, worded by the screen in the app's language),
// else the error as any write's; details: the raw answer (the screen's "Details", for debugging)
function reviewFailure(p, output) {
  const raw = String(output || '').trim().slice(0, 4000);
  const refusal = reviewRefusal(raw);
  return { ok: false, ...(refusal || { error: writeError(p, 'submit a review', output) }), ...(raw ? { details: raw } : {}) };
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
      liveAutoMerge, // #422, #439
      reviewOf: (url) => ctx.prReviewOf?.(url) || null, // #421: Craftorio's review of a person's PR
    });
    return { projects: answer.map((p, i) => ({ ...p, name: list[i]?.name || p.projectId })) };
  }

  // #226: one PR of the project → the detail (body, labels, reviewers, run, fixRounds, timeline) or { error }
  async function pullRequestDetail({ projectId, url } = {}) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    return pullDetail.readPullDetail({ url, runs: runs.listRuns(ctx.ws.runs), runsDir: ctx.ws.runs, viewed: viewedOf(url) }, { reader: reader(), run: runner });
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
    const noun = nounOfUrl(url);
    if (project.error) throw clientError(`The ${noun}s of ${project.name} cannot be read: ${project.error}`);
    const entry = Object.values(project.groups).flat().find((p) => p.url === url);
    if (!entry) throw clientError(`${url} is not an open ${noun} of ${project.name}.`);
    return entry;
  }

  // #230: the platform's words for the request `url` (merge request on GitLab, pull request otherwise)
  const nounOfUrl = (url) => pullDetail.nounOf(parseTarget(url));

  // the live run waiting in this PR's monitor, if any
  const waitingRun = (entry) => {
    const run = entry.runId ? ctx.liveRun?.(entry.runId) : null;
    return run?.prMonitorTarget?.() ? run : null;
  };
  // #422, #439: the run's own auto-merge for the PRs screen (run-pr.js pullAutoMerge): its card's state, else its
  // setting (ctx.auto_merge, null when it started without it); null when no live run waits in that PR's monitor
  const liveAutoMerge = (runId) => {
    const run = waitingRun({ runId });
    if (!run) return null;
    return run.prMonitorCard?.auto_merge || { enabled: !!run.ctx?.auto_merge?.enabled };
  };

  async function mergePullRequest({ projectId, url, admin = false } = {}) {
    const entry = await listed(projectId, url);
    if (waitingRun(entry)) return ctx.mergeRunPr({ runId: entry.runId, admin: !!admin });
    const o = entry.mergeOptions || {};
    if (!(admin ? o.bypass : o.merge)) {
      const above = Number(entry.stack?.position) > 1;
      return { merged: false, blockers: o.blockers || [], error: above ? `stacked: merge the ${nounOfUrl(url)}s below it first` : `blocked: ${(o.blockers || []).join(', ') || 'not mergeable'}` };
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
    if (!entry.mergeOptions?.close) return { closed: false, error: `the ${nounOfUrl(url)} cannot be closed from the app` };
    const r = await runPr.closePr({ url }, { run: runner });
    return { closed: !!r.closed, ...(r.error ? { error: r.error } : {}) };
  }

  // #228: a PR of an existing project → { t: its target ({ platform, host, repo, id }), p: its platform's adapter };
  // anything else is the client's error (#230: a GitLab MR too)
  function requestTarget(projectId, url) {
    if (!projectList(projectId).length) throw clientError(`Project ${projectId} does not exist.`);
    const t = parseTarget(url);
    if (!t || t.kind !== 'pr') throw clientError(`${JSON.stringify(String(url ?? ''))} is not a pull/merge request URL.`);
    return { t, p: resolvePlatform(t.platform) };
  }

  // one call through the runner (the platform's CLI) → { ok, output } (output: what a failed call said)
  async function call(p, args) {
    let r;
    try { r = await runner(p.cli, args); } catch (e) { return { ok: false, output: e?.message }; }
    return Number(r?.exit_code) === 0 ? { ok: true } : { ok: false, output: r?.output || `${p.cli} exited with ${r?.exit_code}` };
  }
  // one write → { ok, error? }; never ok on a failed call
  async function write(p, what, args) {
    const r = await call(p, args);
    return r.ok ? { ok: true } : { ok: false, error: writeError(p, what, r.output) };
  }
  const graphql = (t, query, fields) => ['api', 'graphql', ...github.apiHostArgs({ host: t.host }), '-f', `query=${query}`, ...fields.flatMap((f) => ['-f', f])];
  const onGitlab = (p) => p.id === gitlab.id;
  const repoUrl = (t) => `https://${t.host}/${t.repo}`;

  async function commentPullRequest({ projectId, url, body } = {}) {
    const { t, p } = requestTarget(projectId, url);
    if (!String(body || '').trim()) throw clientError('The comment is empty.');
    if (onGitlab(p)) return write(p, 'comment', gitlab.prCommentCommand({ target: repoUrl(t), n: String(t.id), text: body }).args);
    return write(p, 'comment', ['api', ...github.apiHostArgs({ host: t.host }), `repos/${t.repo}/issues/${t.id}/comments`, '-X', 'POST', '-f', `body=${body}`]);
  }

  async function replyPullRequestThread({ projectId, url, threadId, body } = {}) {
    const { t, p } = requestTarget(projectId, url);
    if (!threadId || !String(body || '').trim()) throw clientError('A reply needs a thread and a body.');
    if (onGitlab(p)) return write(p, 'reply on this discussion', gitlab.discussionReplyCommand(t, threadId, body).args);
    return write(p, 'reply on this thread', graphql(t, runPr.GH_REPLY, [`thread=${threadId}`, `body=${body}`]));
  }

  async function resolvePullRequestThread({ projectId, url, threadId, resolved = true } = {}) {
    const { t, p } = requestTarget(projectId, url);
    if (!threadId) throw clientError('Which thread? threadId is missing.');
    const off = resolved === false;
    const what = off ? 'unresolve this thread' : 'resolve this thread';
    if (onGitlab(p)) return write(p, what, gitlab.discussionResolveCommand(t, threadId, !off).args);
    return write(p, what, graphql(t, off ? UNRESOLVE_QUERY : RESOLVE_QUERY, [`thread=${threadId}`]));
  }

  // a JSON body in a workspace file for `--input`, removed after `fn(file)`
  async function withJsonFile(data, fn) {
    const file = path.join(ctx.ws.root, 'pulls', `review-${crypto.randomUUID()}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data));
    try { return await fn(file); } finally { fs.rmSync(file, { force: true }); }
  }

  // one review with the draft's platform comments (`github`: one review with a JSON body given with --input; #230
  // `gitlab`: see gitlabReview)
  async function submitPullRequestReview({ projectId, url, event = 'comment', body = '' } = {}) {
    const { t, p } = requestTarget(projectId, url);
    const kind = REVIEW_EVENTS[event || 'comment'];
    if (!kind) throw clientError(`${JSON.stringify(event)} is not a review: approve, request_changes or comment.`);
    const comments = pullDrafts.readDraft(ctx.ws, url).comments.filter((c) => c.to === p.id && c.path && c.line);
    const text = String(body || '').trim();
    // nothing to post (a retry after a published review): no call, and the screen says nothing was published
    if (kind === 'COMMENT' && !comments.length && !text) return { ok: true, nothing: true };
    if (onGitlab(p)) return gitlabReview({ t, p, url, kind, comments, text });
    const review = { event: kind, body: text, comments: comments.map((c) => ({ path: c.path, line: c.line, side: 'RIGHT', body: c.body })) };
    const r = await withJsonFile(review, (file) => call(p, ['api', ...github.apiHostArgs({ host: t.host }), `repos/${t.repo}/pulls/${t.id}/reviews`, '-X', 'POST', '--input', file]));
    // only what was posted leaves the draft (a `github` comment without a line stays, never lost unposted); a refused
    // review keeps it all
    if (!r.ok) return reviewFailure(p, r.output);
    pullDrafts.removeDraftComments(ctx.ws, url, comments.map((c) => c.id));
    return { ok: true };
  }

  // #229: the check actions act on a GitHub PR or (#230) a GitLab MR of an existing project → { t, p }; another
  // platform has no checks to act on
  function checksTarget(projectId, url) {
    const target = requestTarget(projectId, url);
    if (target.p.id !== github.id && !onGitlab(target.p)) throw clientError(`Check actions from the app are not available on ${target.p.label}.`);
    return target;
  }

  // #229: a PR's checks now (logs read only with `logs`), its branch, state and fork flag → { checks, head, state,
  // fork } or { error } (#230: an MR's pipeline jobs, its source branch)
  const checksNow = (url, logs = false) => pullDetail.readPullChecks({ url }, { reader: reader(), run: logs ? runner : null });
  const unknownCheck = (name, url) => ({ error: `The ${nounOfUrl(url)} has no check ${JSON.stringify(String(name ?? ''))}.` });
  // #229: the checks named `name` (two workflows may share one): the failed ones when any failed, else `rest`'s
  const namedChecks = (checks, name, rest) => {
    const named = checks.filter((c) => c.name === name);
    const failed = named.filter((c) => c.bucket === 'fail');
    return failed.length ? failed : rest(named);
  };

  // #229: reruns the failed jobs of the check's workflow runs (each failed check of that name) → { ok: true, checks }
  // (read again) or { error }
  // (#230: on a GitLab MR each failed job of that name is retried, `glab api …/jobs/<id>/retry -X POST`)
  async function rerunPullRequestCheck({ projectId, url, name } = {}) {
    const { t, p } = checksTarget(projectId, url);
    const before = await checksNow(url);
    if (before.error) return { error: before.error };
    const checks = namedChecks(before.checks, name, (named) => named.slice(0, 1));
    if (!checks.length) return unknownCheck(name, url);
    const gl = onGitlab(p);
    const idOf = (c) => (gl ? gitlab.jobIdOf(c.url) : github.checkRunOf(c.url)?.run);
    const other = checks.find((c) => !idOf(c));
    if (other) return { error: `The check ${other.name} is not a ${gl ? 'GitLab CI' : 'GitHub Actions'} job: rerun it from its own page${other.url ? ` (${other.url})` : ''}.` };
    for (const id of new Set(checks.map(idOf))) {
      const r = gl
        ? await write(p, 'retry this job', gitlab.jobRetryCommand(t, id).args)
        : await write(github, 'rerun this check', github.runRerunCommand(t, id).args);
      if (!r.ok) return { error: r.error };
    }
    const after = await checksNow(url, true);
    return { ok: true, ...(after.error ? {} : { checks: after.checks }) };
  }

  // #229: "Open a fix run" on a failed check → { runId } or { error }; nothing starts for a passed or skipped one, nor
  // on a fork's PR (its branch is not in the project's repository) or one that is not open (its branch may be gone)
  async function startPullRequestFixRun({ projectId, url, name } = {}) {
    const { t } = checksTarget(projectId, url);
    const noun = nounOfUrl(url);
    const project = projectList(projectId)[0];
    if (!project.folder) return { error: 'The project has no folder: a fix run needs its repository.' };
    const read = await checksNow(url);
    if (read.error) return { error: read.error };
    if (read.fork) return { error: `The ${noun} comes from a fork: its branch ${read.head || ''} is not in the project's repository, so a fix run cannot work on it.` };
    if (read.state !== 'open') return { error: `The ${noun} is ${read.state}: a fix run works on an open ${noun}'s branch.` };
    // the failed checks of that name, or one rerunning after a failure (the screen offers it on the checks it saw
    // failed): a passed or skipped one has nothing to fix
    const checks = namedChecks(read.checks, name, (named) => named.filter((c) => c.bucket === 'pending').slice(0, 1));
    if (!checks.length) return read.checks.some((c) => c.name === name) ? { error: `The check ${name} did not fail: there is nothing to fix.` } : unknownCheck(name, url);
    if (!read.head) return { error: `The ${noun}'s branch cannot be read: the fix run has no branch to work on.` };
    // only the logs of the checks to fix
    const failed = await Promise.all(checks.map(async (c) => ({ ...c, log: c.bucket === 'fail' ? await pullDetail.readCheckLog(t, c, runner) : null })));
    // the project's workflow for fixes (its installed file when the workflows are listed, as the Backlog runs it)
    const entry = projects.workflowForKind(project, 'fix');
    const target = ctx.listWorkflows ? DefaultWorkflow.kindTarget(entry, projectListing(ctx, project).map((w) => w.file)) : { file: null, inputs: { ...entry.inputs } };
    const file = target.file || `${entry.name}.yaml`;
    const mode = target.inputs.mode === 'fork' ? 'fork' : 'remote';
    const typed = { ...target.inputs, task: fixTask(failed, url, read.head, noun), repo_path: project.folder, base_branch: read.head, mode };
    // never merged by the run: no auto-merge input, whatever the project's defaults say
    const notices = [{ level: 'info', message: `Started from the PRs screen: a fix for the failed check ${name} of ${url}, as a ${noun} on its branch ${read.head}.` }];
    const inputs = Object.fromEntries(Object.entries(withProjectDefaults(ctx, { file, inputs: typed, projectId: project.id, notices })).filter(([k]) => !/auto_?merge/i.test(k)));
    try {
      const started = await ctx.startWorkflowRun({ file, inputs, mock: simulation.simulationOnly(), projectId: project.id, notices });
      return { runId: String(started.runId) };
    } catch (e) {
      return { error: `The fix run could not start: ${String(e?.message || e)}` };
    }
  }

  // #230: GitLab has no review object: each draft comment is a diff discussion on its line (its position from the
  // MR's diff_refs and its diff: diffPosition), approve is `glab mr approve`, the body a note posted last (a failed
  // approve posts nothing: the retry never posts the body twice). GitLab has no "request changes" call in glab or the
  // REST API: said, with no call. Each posted comment leaves the draft; the first failure stops the rest.
  async function gitlabReview({ t, p, url, kind, comments, text }) {
    if (kind === 'REQUEST_CHANGES') return { ok: false, error: 'GitLab has no "request changes" review from the app: leave a comment, or set it on GitLab.' };
    const posted = [];
    let r = { ok: true };
    if (comments.length) {
      const [refs, changes] = await Promise.all([mrDiffRefs(t), pullChanges(t)]);
      for (const c of comments) {
        const position = { position_type: 'text', base_sha: refs.base, start_sha: refs.start, head_sha: refs.head, ...diffPosition(changes, c) };
        r = await withJsonFile({ body: c.body, position }, (file) => write(p, 'comment on this line', gitlab.diffDiscussionCommand(t, file).args));
        if (!r.ok) break;
        posted.push(c.id);
      }
      pullDrafts.removeDraftComments(ctx.ws, url, posted);
    }
    if (r.ok && kind === 'APPROVE') r = await write(p, 'approve', gitlab.requestApproveCommand(t).args);
    if (r.ok && text) r = await write(p, 'comment', gitlab.prCommentCommand({ target: repoUrl(t), n: String(t.id), text }).args);
    return r;
  }

  // the PR's files with their patches (an MR's diffs in GitHub's file shape: pull-gitlab.js changeOf), [] when they
  // cannot be read
  async function pullChanges(t) {
    return pullFiles.readPullFileList({ t }, { reader: (cli, args) => Promise.resolve().then(() => (reader() || runPr.readJson)(cli, args)) }).catch(() => []);
  }

  // #421: whether a note's line is in the PR's diff (an added or an unchanged line of a hunk of its file); the platform
  // refuses a line comment elsewhere
  function inDiff(changes, n) {
    const f = changes.find((x) => x.filename === n.file);
    return !!f && pullFiles.hunksOf(f.patch).some((h) => h.lines.some((l) => l.new === Number(n.line)));
  }

  // #421: the PR review's facts read from the platform: its changed files (their paths) and its description (the
  // detail) → { files, body }; what cannot be read is empty
  async function prReviewFacts({ projectId, url } = {}) {
    const { t } = requestTarget(projectId, url);
    const [changes, detail] = await Promise.all([pullChanges(t), pullRequestDetail({ projectId, url }).catch(() => null)]);
    return { files: changes.map((f) => String(f.filename || '')).filter(Boolean), body: String((detail && !detail.error && detail.body) || '') };
  }

  // a draft comment on the new side's line → its diff position's paths and lines: the file's old path (a renamed
  // file's), new_line on an added line, old_line too on an unchanged one (GitLab refuses it without: line_code can't be
  // blank); a line the diff does not show keeps new_line only
  function diffPosition(changes, c) {
    const f = changes.find((x) => x.filename === c.path);
    const line = f ? pullFiles.hunksOf(f.patch).flatMap((h) => h.lines).find((l) => l.new === Number(c.line)) : null;
    return {
      old_path: f?.previous_filename || c.path, new_path: c.path, new_line: c.line,
      ...(line?.kind === 'context' && line.old != null ? { old_line: line.old } : {}),
    };
  }

  // #421: Craftorio's own review of a person's PR (the pr-review area, at the end of a pr-review run): on GitHub one
  // review (engine/pr-review.js githubReviewPayload: the score, the notes as line comments, APPROVE / REQUEST_CHANGES
  // by the threshold); on GitLab the notes as diff discussions, an approval at or above the threshold and the note
  // (gitlabReviewPayload; no "request changes" there). A note on a line the diff does not show goes to the body (the
  // platform refuses the comment, GitHub the whole review with it). A refused GitHub review (approving one's own PR) is
  // posted again once as a plain comment with every note in its body; on GitLab a refused line or approval is said in
  // the note. → { ok, event (APPROVE | REQUEST_CHANGES | COMMENT: what the PR shows), error?, pending? (GitLab: only
  // the note is left, see postGitlabReview) }. Never a merge.
  async function postPrReview({ projectId, url, review } = {}) {
    const { t, p } = requestTarget(projectId, url);
    const changes = await pullChanges(t);
    // the diff unread: every note stays as it is (the fallback below still posts the review)
    const notes = prReview.bodyNotesOffDiff(review.notes, changes.length ? (n) => inDiff(changes, n) : null);
    if (onGitlab(p)) return postGitlabReview({ t, p, review: { ...review, notes }, changes });
    const post = (body) => withJsonFile(body, (file) => write(p, 'submit a review', ['api', ...github.apiHostArgs({ host: t.host }), `repos/${t.repo}/pulls/${t.id}/reviews`, '-X', 'POST', '--input', file]));
    const gh = prReview.githubReviewPayload({ ...review, notes });
    const r = await post(gh);
    if (r.ok) return { ...r, event: gh.event };
    const again = await post({ commit_id: gh.commit_id, event: REVIEW_EVENTS.comment, body: prReview.reviewBody({ ...review, notes: prReview.allNotesInBody(notes) }) });
    return again.ok ? { ...again, event: REVIEW_EVENTS.comment, refused: r.error } : { ok: false, error: `${r.error}; posted as a comment: ${again.error}` };
  }

  // #421: on GitLab each line note is a diff discussion at its diffPosition (a renamed file's old path, an unchanged
  // line's old line); a refused one, or a refused approval (one's own MR), is said in the note posted last. A failed
  // note returns `pending` ({ text, event }: the discussions and the approval are done); a retry given it back as
  // `review.pending` posts only that note, never the discussions twice
  async function postGitlabReview({ t, p, review, changes }) {
    const note = (text) => write(p, 'comment', gitlab.prCommentCommand({ target: repoUrl(t), n: String(t.id), text }).args);
    if (review.pending?.text) {
      const again = await note(String(review.pending.text));
      return again.ok ? { ...again, event: review.pending.event } : { ...again, pending: review.pending };
    }
    const refs = await mrDiffRefs(t);
    const gl = prReview.gitlabReviewPayload({ ...review, head: review.head || refs.head, base: refs.base, start: refs.start });
    const refused = [];
    for (const d of gl.discussions) {
      const position = { ...d.position, ...diffPosition(changes, { path: d.position.new_path, line: d.position.new_line }) };
      const r = await withJsonFile({ body: d.body, position }, (file) => write(p, 'comment on this line', gitlab.diffDiscussionCommand(t, file).args));
      if (!r.ok) refused.push(`- \`${position.new_path}:${position.new_line}\`: ${d.body}`);
    }
    let event = gl.approve ? REVIEW_EVENTS.approve : REVIEW_EVENTS.request_changes;
    let approval = '';
    if (gl.approve) {
      const a = await write(p, 'approve', gitlab.requestApproveCommand(t).args);
      if (!a.ok) { event = REVIEW_EVENTS.comment; approval = `The approval could not be given: ${a.error}`; }
    }
    const text = [gl.note, refused.length ? ['Notes GitLab refused on their line:', ...refused].join('\n') : '', approval].filter(Boolean).join('\n\n');
    const r = await note(text);
    return r.ok ? { ...r, event } : { ...r, pending: { text, event } };
  }

  // the MR's diff_refs (glab mr view), its head sha when GitLab gives none
  async function mrDiffRefs(t) {
    const c = gitlab.requestViewCommand(t);
    const mr = await Promise.resolve().then(() => (reader() || runPr.readJson)(c.cli, c.args)).catch(() => null);
    const refs = mr?.diff_refs || {};
    return { base: refs.base_sha || null, start: refs.start_sha || null, head: refs.head_sha || mr?.sha || null };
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
    if (!opened) return { queued: false, error: `No run opened this ${nounOfUrl(url)}: there are no agents to send the comments to.` };
    const run = waitingRun({ runId: opened.runId ?? opened.id });
    if (!run) return { queued: false, error: `The run that opened this ${nounOfUrl(url)} is not waiting in its PR monitor: resume it to send the comments.` };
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
    postPrReview,
    prReviewFacts,
    pullRequestDetail,
    pullRequestDraft,
    pullRequestFiles,
    pullRequestFileViewed,
    removePullRequestDraftComment,
    replyPullRequestThread,
    rerunPullRequestCheck,
    resolvePullRequestThread,
    sendPullRequestDraftToAgents,
    startPullRequestFixRun,
    submitPullRequestReview,
  };
};
