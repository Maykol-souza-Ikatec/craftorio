// #230 the MRs screen's channels on a GitLab project (service/channels/pulls.js, service/areas/pulls.js): the list and
// the detail answer for GitLab, and the write channels act on a merge request through glab: a note, a reply in a
// discussion, resolve / unresolve, approve, the review draft's comments as diff discussions, merge / close, send to the
// agents, and the fix asked from the run's PR monitor on an MR. Acceptance tests, written before the code.
// Seams (as pulls-review-228.test.js / pulls-area-812.test.js / pr-fix-811.test.js): the service on a scratch workspace
// (./helpers makeService; every call is checked against the channel's schemas), or the runs + pulls areas on a small ctx
// over that workspace (a live run is a fake entry of ctx.active); glab through the host's readPrJson / runPrCommand (the
// fake of ../run/pulls-glab-fake-230.js records every call and tells the writes apart).
// The interface these tests assume (the developer picks the glab calls; the tests read only what was sent):
//   - pulls:comment       → a note on the MR: `glab mr note <iid> -m …` or `glab api …/merge_requests/<iid>/notes` (POST)
//   - pulls:reply         → a note in the discussion: `glab api …/merge_requests/<iid>/discussions/<id>/notes` (POST)
//   - pulls:resolveThread → `glab api …/merge_requests/<iid>/discussions/<id>` (PUT) with resolved=true | false
//   - pulls:submitReview approve → `glab mr approve <iid>` or `glab api …/merge_requests/<iid>/approve` (POST), the body
//     (when given) posted as a note too; comment → the draft's platform comments as diff discussions (path, line, body)
//   - pulls:submitReview request_changes: GitLab has no stable "request changes" call in glab / the REST API. ASSUMPTION:
//     either the developer makes a real GitLab call (ok: true and at least one write), or the answer says GitLab lacks
//     it (ok: false, an error naming GitLab, no write). Never ok: true without a call ("said, not faked").
//   - the review draft's platform target on a GitLab MR is the platform's id, 'gitlab' (the Preview sends ui.platform,
//     pulls:list's platform); the `agent` comments never go to GitLab.
//   - a refusal for permission (glab: 403 Forbidden) answers ok: false and says the permission is missing, naming
//     GitLab's account, not GitHub's.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const { at, D1, D2, REPO, fakeGlab, urlOf } = require('../run/pulls-glab-fake-230');

const RUN = '20261120-100000-gitlab230';
const settle = (p) => Promise.resolve().then(() => p).then((r) => r ?? {}, (e) => ({ thrown: String(e?.message || e) }));
const refusal = (r) => String(r.error ?? r.thrown ?? '');

// the service with one project on gitlab.com/acme/shop and the fake glab behind the host's seams
async function setup(t, glabOpts = {}) {
  const glab = fakeGlab(glabOpts);
  const { service, api } = makeService(t, { readPrJson: (cli, args) => glab.reader(cli, args), runPrCommand: (cli, args) => glab.runner(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pulls-gitlab-230-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  return { glab, service, api, projectId: p.id };
}
const call = (api, channel, params) => settle(api[channel]?.(params));

// the runs + pulls areas on a small ctx over workspace `ws` → its channel caller
function areasOn(ws, glab) {
  const ctx = { ws, events: new EventEmitter(), host: { readPrJson: (cli, args) => glab.reader(cli, args), runPrCommand: (cli, args) => glab.runner(cli, args) } };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/pulls')(ctx));
  const channels = require('../../service/channels/pulls')(ctx);
  const send = (channel, params) => {
    const entry = channels.find((c) => c.channel === channel);
    return entry ? settle(entry.fn(params)) : Promise.resolve({ missing: channel });
  };
  return { ctx, send };
}

// a run that opened MR 11 and waits in its PR monitor (events in the workspace's runs, live in ctx.active); `card`:
// the card the owner saw
function liveRunOn(ctx, projectId, card = { state: 'open', detail: 'open', head: 'bbb2222', requests: [], review: { status: 'none', by: [] } }) {
  const runDir = path.join(ctx.ws.runs, RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const events = [
    { ts: at('10:00'), type: 'workflow.started', workflow: 'Fix', project_id: projectId, issues: [{ number: 902, title: 'The MRs count is lost' }], inputs: { mode: 'remote' }, mock: false, run_dir: runDir },
    { ts: at('10:19'), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: at('10:20'), type: 'step.finished', step_id: 'pr_open', duration_ms: 60000, output: { pr_url: urlOf(11), pr_number: 11 } },
    { ts: at('10:21'), type: 'step.started', step_id: 'pr_monitor', step_type: 'action' },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: RUN, ...e })).join('\n')}\n`);
  const asked = [];
  ctx.active.set(RUN, {
    runId: RUN, projectId, mock: false, status: 'running', approvals: new Map(), prMonitor: 'pr_monitor',
    ctx: { inputs: { mode: 'remote' } }, pendingGates: () => [], displayNames: () => ({ steps: {} }), stop: () => {},
    prMonitorTarget: () => ({ stepId: 'pr_monitor', url: urlOf(11), card }),
    prFixFromApp: (a) => { asked.push(a); return { queued: true, round: asked.length }; },
  });
  return asked;
}

const AGENT_NOTE = { path: 'src/count.js', line: 3, body: 'Rename makeBadge to countBadge.', to: 'agent' };
const GL_NOTE = { path: 'src/count.js', line: 12, body: 'Use a const here.', to: 'gitlab' };
const bodies = (draft) => (Array.isArray(draft?.comments) ? draft.comments : []).map((c) => c.body).sort();
const anySent = (glab, re) => glab.writes().some((w) => re.test(w.sent));

// ---- the list and the detail through the channels (Parity) ------------------------------------------------------

test('#230 pulls:list on a GitLab project answers platform gitlab, the MRs of the state and the counts, within its schema', async (t) => {
  const { api, projectId } = await setup(t);
  const answer = await api['pulls:list']({ projectId, state: 'merged' });
  const p = answer?.projects?.[0] || {};
  assert.deepEqual(
    [p.platform, p.error ?? null, (p.pulls || []).map((x) => x.number).sort((a, b) => a - b), p.counts],
    ['gitlab', null, [21, 22], { open: 6, merged: 2, closed: 2 }],
  );
});

test('#230 pulls:detail on a GitLab MR answers its threads and files, within its schema', async (t) => {
  const { api, projectId } = await setup(t);
  const d = await api['pulls:detail']({ projectId, url: urlOf(11) });
  assert.deepEqual(
    [d?.error ?? null, (d?.threads || []).some((th) => th.id === D1), (d?.files || []).some((f) => f.path === 'src/count.js')],
    [null, true, true],
  );
});

// ---- the review actions on GitLab (Parity with #228) -------------------------------------------------------------

test('#230 pulls:comment posts one note on the MR with the body', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:comment', { projectId, url: urlOf(11), body: 'Merging after the release.' });
  const w = glab.writes();
  assert.deepEqual(
    [r.ok, w.length, /\bmr note\b.*\b11\b|merge_requests\/11\/notes/.test(w[0]?.sent || ''), (w[0]?.sent || '').includes('Merging after the release.'), w[0]?.cli],
    [true, 1, true, true, 'glab'], JSON.stringify(r),
  );
});

test('#230 pulls:reply adds a note to the discussion', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:reply', { projectId, url: urlOf(11), threadId: D1, body: 'Done in bbb2222.' });
  const sent = glab.writes()[0]?.sent || '';
  assert.deepEqual(
    [r.ok, glab.writes().length, sent.includes(`merge_requests/11/discussions/${D1}/notes`), sent.includes('Done in bbb2222.')],
    [true, 1, true, true], JSON.stringify(r),
  );
});

test('#230 pulls:resolveThread resolves the discussion (resolved=true)', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:resolveThread', { projectId, url: urlOf(11), threadId: D1, resolved: true });
  const sent = glab.writes()[0]?.sent || '';
  assert.deepEqual([r.ok, glab.writes().length, sent.includes(`merge_requests/11/discussions/${D1}`), /resolved\W*true/.test(sent)], [true, 1, true, true], JSON.stringify(r));
});

test('#230 pulls:resolveThread with resolved false unresolves the discussion (resolved=false)', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:resolveThread', { projectId, url: urlOf(11), threadId: D2, resolved: false });
  const sent = glab.writes()[0]?.sent || '';
  assert.deepEqual([r.ok, glab.writes().length, sent.includes(`discussions/${D2}`), /resolved\W*false/.test(sent)], [true, 1, true, true], JSON.stringify(r));
});

test('#230 pulls:submitReview approve approves the MR through glab, and posts the body', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: 'Ship it.' });
  assert.deepEqual(
    [r.ok, anySent(glab, /\bmr approve\b.*\b11\b|merge_requests\/11\/approve\b/), anySent(glab, /Ship it\./)],
    [true, true, true], JSON.stringify([r, glab.writes().map((w) => w.sent)]),
  );
});

test('#230 pulls:submitReview request_changes is either a real GitLab call or said to be missing on GitLab, never ok without a call', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'request_changes', body: 'The count is still lost.' });
  const writes = glab.writes().length;
  const madeTheCall = r.ok === true && writes >= 1;
  const saidMissing = r.ok !== true && /gitlab/i.test(refusal(r)) && writes === 0;
  assert.equal(madeTheCall || saidMissing, true, JSON.stringify([r, glab.writes().map((w) => w.sent)]));
});

test('#230 a review draft comment for GitLab (to: gitlab) is kept with its path and line', async (t) => {
  const { api, projectId } = await setup(t);
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: GL_NOTE });
  const d = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual((d.comments || []).map((c) => [c.path, c.line, c.body, c.to]), [['src/count.js', 12, GL_NOTE.body, 'gitlab']], JSON.stringify(d));
});

test('#230 submitting the review posts the draft\'s GitLab comments on their lines, not the agents\' one, and they leave the draft', async (t) => {
  const { glab, api, projectId } = await setup(t);
  for (const comment of [AGENT_NOTE, GL_NOTE]) await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment });
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  const after = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  const posted = glab.writes().find((w) => w.sent.includes(GL_NOTE.body))?.sent || '';
  assert.deepEqual(
    [r.ok, posted.includes('src/count.js'), /\b12\b/.test(posted), anySent(glab, /makeBadge/), bodies(after)],
    [true, true, true, false, [AGENT_NOTE.body]], JSON.stringify([r, glab.writes().map((w) => w.sent)]),
  );
});

// review fix: GitLab refuses a diff discussion on an unchanged (context) line without old_line (400, line_code can't be
// blank; the fake checks it as GitLab does): src/count.js's line 13 is a context line, line 12 in the old file
test('#230 a draft comment on an unchanged line of the diff is posted with both its old and new line, and leaves the draft', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const CONTEXT_NOTE = { path: 'src/count.js', line: 13, body: 'Keep this return as it is.', to: 'gitlab' };
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: CONTEXT_NOTE });
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  const after = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  const posted = glab.writes().find((w) => w.sent.includes(CONTEXT_NOTE.body) && !w.failed);
  const pos = posted?.input?.position || {};
  assert.deepEqual(
    [r.ok, [pos.old_path, pos.new_path, Number(pos.old_line), Number(pos.new_line)], bodies(after)],
    [true, ['src/count.js', 'src/count.js', 12, 13], []], JSON.stringify([r, glab.writes().map((w) => [w.sent, w.failed])]),
  );
});

// review fix: a renamed file's diff discussion names its old path as old_path (docs/guide.md → docs/the-guide.md; the
// screen's draft keeps the new path); line 1 is an added line: new_line only
test('#230 a draft comment on a renamed file is posted with the file\'s old path as old_path and its new path as new_path', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const RENAMED_NOTE = { path: 'docs/the-guide.md', line: 1, body: 'Title case for the heading?', to: 'gitlab' };
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: RENAMED_NOTE });
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  const posted = glab.writes().find((w) => w.sent.includes(RENAMED_NOTE.body) && !w.failed);
  const pos = posted?.input?.position || {};
  assert.deepEqual(
    [r.ok, [pos.old_path, pos.new_path, Number(pos.new_line), pos.old_line ?? null]],
    [true, ['docs/guide.md', 'docs/the-guide.md', 1, null]], JSON.stringify([r, glab.writes().map((w) => [w.sent, w.failed])]),
  );
});

// review fix: approve failed after the body was posted; the retry approves and never posts the body a second time
test('#230 a review retried after approve failed approves the MR and posts its body only once', async (t) => {
  const { glab, api, projectId } = await setup(t, { failOnce: /\bmr approve\b|merge_requests\/11\/approve\b/ });
  const first = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: 'Ship it.' });
  const retry = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: 'Ship it.' });
  const ok = glab.writes().filter((w) => !w.failed);
  const approvals = ok.filter((w) => /\bmr approve\b.*\b11\b|merge_requests\/11\/approve\b/.test(w.sent)).length;
  const bodiesPosted = ok.filter((w) => w.sent.includes('Ship it.')).length;
  assert.deepEqual(
    [first.ok === true, retry.ok, approvals, bodiesPosted],
    [false, true, 1, 1], JSON.stringify([first, retry, glab.writes().map((w) => [w.sent, w.failed])]),
  );
});

// review fix: the engine's own words for a GitLab MR say merge request, never pull request
const saysMergeRequest = (r) => [/merge request/i.test(refusal(r)), /pull request/i.test(refusal(r))];

test('#230 pulls:detail of a deleted MR (404) answers an error that says merge request, not pull request', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: urlOf(99) });
  assert.deepEqual(saysMergeRequest(r), [true, false], JSON.stringify(r));
});

test('#230 pulls:detail of an MR the account cannot read (403) answers an error that says merge request, not pull request', async (t) => {
  const { api, projectId } = await setup(t, { readDenied: 'glab: 403 Forbidden (GET https://gitlab.com/api/v4/projects/acme%2Fshop/merge_requests/11)' });
  const r = await call(api, 'pulls:detail', { projectId, url: urlOf(11) });
  assert.deepEqual(saysMergeRequest(r), [true, false], JSON.stringify(r));
});

test('#230 pulls:merge of an MR the list does not offer (merged already) is refused in words that say merge request', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:merge', { projectId, url: urlOf(21) });
  assert.deepEqual([r.merged === true, glab.writes().length, ...saysMergeRequest(r)], [false, 0, true, false], JSON.stringify(r));
});

test('#230 pulls:close of an MR the list does not offer (closed already) is refused in words that say merge request', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:close', { projectId, url: urlOf(31) });
  assert.deepEqual([r.closed === true, glab.writes().length, ...saysMergeRequest(r)], [false, 0, true, false], JSON.stringify(r));
});

// review fix: more than 100 discussions (105 system notes first, as GitLab answers them oldest first): the MR's threads
// on the second page of 100 are read too, and no system note becomes a thread
test('#230 pulls:detail of an MR with more than 100 discussions answers the threads of the second page, the resolved one too', async (t) => {
  const { api, projectId } = await setup(t, { manyDiscussions: 105 });
  const d = await call(api, 'pulls:detail', { projectId, url: urlOf(11) });
  const threads = (d.threads || []).map((th) => [th.id, !!th.resolved]).sort();
  assert.deepEqual([d.error ?? null, threads], [null, [[D1, false], [D2, true]].sort()], JSON.stringify(d.error ?? d.threads));
});

test('#230 a note glab refuses with 403 Forbidden is not reported as posted: the reason names the missing permission, on GitLab', async (t) => {
  const { api, projectId } = await setup(t, { denied: 'glab: 403 Forbidden (POST https://gitlab.com/api/v4/projects/acme%2Fshop/merge_requests/11/notes)' });
  const r = await call(api, 'pulls:comment', { projectId, url: urlOf(11), body: 'Merging after the release.' });
  assert.deepEqual([r.ok === true, /permission/i.test(refusal(r)), /github/i.test(refusal(r))], [false, true, false], JSON.stringify(r));
});

// ---- merge and close an MR (Parity with #810 / #812) --------------------------------------------------------------

test('#230 pulls:merge merges a ready MR no run opened with glab mr merge', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:merge', { projectId, url: urlOf(16) });
  const merges = glab.writes().filter((w) => w.args[0] === 'mr' && w.args[1] === 'merge');
  assert.deepEqual([r.merged, merges.length, merges[0]?.args.includes('16')], [true, 1, true], JSON.stringify([r, glab.writes().map((w) => w.sent)]));
});

test('#230 pulls:close closes an MR with glab mr close', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:close', { projectId, url: urlOf(16) });
  const closes = glab.writes().filter((w) => w.args[0] === 'mr' && w.args[1] === 'close');
  assert.deepEqual([r.closed, closes.length, closes[0]?.args.includes('16')], [true, 1, true], JSON.stringify(r));
});

// ---- the agents on an MR (Parity with #228 send to the agents and #811 the fix) -----------------------------------

test('#230 send to the agents on a run\'s MR: the run gets one fix round with the agents\' comments only, nothing goes to GitLab', async (t) => {
  const { glab, service, projectId } = await setup(t);
  const { ctx, send } = areasOn(service.workspace(), glab);
  const asked = liveRunOn(ctx, projectId);
  await send('pulls:draftAdd', { projectId, url: urlOf(11), comment: AGENT_NOTE });
  await send('pulls:draftAdd', { projectId, url: urlOf(11), comment: GL_NOTE });
  const r = await send('pulls:sendToAgents', { projectId, url: urlOf(11) });
  const prompt = String(asked[0]?.prompt || '');
  assert.deepEqual(
    [r.queued, asked.length, prompt.includes(AGENT_NOTE.body), prompt.includes('src/count.js'), prompt.includes(GL_NOTE.body), glab.writes().length],
    [true, 1, true, true, false, 0], JSON.stringify(r),
  );
});

test('#230 send to the agents is refused for an MR no run opened, and no run gets anything', async (t) => {
  const { glab, service, projectId } = await setup(t);
  const { ctx, send } = areasOn(service.workspace(), glab);
  const asked = liveRunOn(ctx, projectId);
  await send('pulls:draftAdd', { projectId, url: urlOf(16), comment: AGENT_NOTE });
  const r = await send('pulls:sendToAgents', { projectId, url: urlOf(16) });
  assert.deepEqual([r.missing ?? null, r.queued === true, refusal(r).length > 0, asked.length], [null, false, true, 0], JSON.stringify(r));
});

test('#230 the PR monitor\'s card of an MR lists its open discussion (trusted Developer) and bob\'s changes request, not the resolved one', async (t) => {
  const { glab } = await setup(t);
  const card = await require('../../domains/run/run-pr').fetchPrMonitor({ url: urlOf(11) }, { reader: glab.reader });
  const requests = (card?.requests || []).map((q) => [q.id, q.kind, q.author, q.trusted]);
  assert.deepEqual(
    [requests.find((q) => q[0] === `discussion:${D1}`), requests.some((q) => q[0] === `discussion:${D2}`), requests.some((q) => q[1] === 'changes_requested' && q[2] === 'bob')],
    [[`discussion:${D1}`, 'comment', 'bob', true], false, true], JSON.stringify(card),
  );
});

test('#230 Ask for a fix on an MR: the picked discussion reaches the run once, quoted with its note link, with the owner\'s note', async (t) => {
  const { glab, service, projectId } = await setup(t);
  const { ctx } = areasOn(service.workspace(), glab);
  const card = await require('../../domains/run/run-pr').fetchPrMonitor({ url: urlOf(11) }, { reader: glab.reader });
  const asked = liveRunOn(ctx, projectId, card);
  const r = await settle(ctx.askRunPrFix?.({ runId: RUN, ids: [`discussion:${D1}`], note: 'Keep the public API.' }));
  const prompt = String(asked[0]?.prompt || '');
  assert.deepEqual(
    [r.queued, asked.length, prompt.split('\n').some((l) => /^\s*>.*Rename this to itemCount\./.test(l)), prompt.includes(`${urlOf(11)}#note_101`), prompt.includes('Keep the public API.')],
    [true, 1, true, true, true], JSON.stringify(r),
  );
});

// ---- pipelines on an MR (Parity with #229: the checks, the failed job's log, retry, a fix run) --------------------
// The interface (as #229's, pulls-checks-229.test.js): a GitLab MR's checks are its head pipeline's jobs ({ name,
// bucket: pass | fail | pending | skipping, durationSec, url: the job's page }); a failed job carries log: the end of
// its trace, readable (no ANSI escapes), or null when the trace cannot be read. pulls:rerunCheck { name } retries that
// check's failed job (`glab ci retry <job>` or `glab api …/jobs/<id>/retry -X POST`) and answers the checks read again.
// pulls:fixRun on an open MR starts a fix run on its source branch; a fork's MR or one not open is refused.

const MR14 = urlOf(14);
const checksIn = (r) => (Array.isArray(r?.checks) ? r.checks : []);
const checkIn = (r, name) => checksIn(r).find((c) => c.name === name) || {};
const retriesOf = (glab) => glab.writes().map((w) => (/\bci retry\s+(\d+)|\/jobs\/(\d+)\/retry\b/.exec(w.sent) || []).slice(1).find(Boolean)).filter(Boolean);

// the runs + pulls areas with ctx.startWorkflowRun recording its options (as pulls-checks-229.test.js)
async function fixRunOnMr(t, iid, name, glabOpts = {}) {
  const { glab, service, projectId } = await setup(t, glabOpts);
  const { ctx, send } = areasOn(service.workspace(), glab);
  const starts = [];
  ctx.startWorkflowRun = async (opts) => { starts.push(JSON.parse(JSON.stringify(opts))); return { runId: `run-fix-${starts.length}`, runDir: path.join(ctx.ws.runs, `run-fix-${starts.length}`) }; };
  const r = await send('pulls:fixRun', { projectId, url: urlOf(iid), name });
  return { r, starts, start: starts[0] || {}, glab };
}

test('#230 pulls:detail of a GitLab MR lists its pipeline\'s jobs as checks: bucket, duration in seconds, the job\'s page', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: MR14 });
  const rows = Object.fromEntries(checksIn(r).map((c) => [c.name, [c.bucket, c.durationSec, c.url]]));
  assert.deepEqual(
    [rows.lint, rows.test, rows.pages?.[0]],
    [['fail', 41, `${REPO}/-/jobs/9141`], ['pass', 95, `${REPO}/-/jobs/9142`], 'skipping'],
    JSON.stringify(r.checks ?? r),
  );
});

test('#230 a failed GitLab job carries the end of its trace, readable: the error lines, no ANSI escapes', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: MR14 });
  const log = String(checkIn(r, 'lint').log ?? '');
  assert.deepEqual(
    [log.includes('no-unused-vars'), log.includes('ERROR: Job failed: exit code 1'), log.includes('\u001b')],
    [true, true, false], JSON.stringify(checkIn(r, 'lint')),
  );
});

test('#230 a GitLab trace that cannot be read leaves log null and the detail still answers its checks', async (t) => {
  const { api, projectId } = await setup(t, { traceFails: 'glab: 404 Not Found (trace expired)' });
  const r = await call(api, 'pulls:detail', { projectId, url: MR14 });
  const lint = checkIn(r, 'lint');
  assert.deepEqual([r.error ?? null, r.thrown ?? null, lint.bucket, lint.log ?? null, checksIn(r).length], [null, null, 'fail', null, 3], JSON.stringify(r.checks ?? r));
});

test('#230 pulls:rerunCheck on a GitLab MR retries the failed job and answers the checks read again (lint pending)', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: MR14, name: 'lint' });
  assert.deepEqual(
    [r.ok, retriesOf(glab), glab.writes().length, checkIn(r, 'lint').bucket, checkIn(r, 'test').bucket],
    [true, ['9141'], 1, 'pending', 'pass'], JSON.stringify([r, glab.writes().map((w) => w.sent)]),
  );
});

test('#230 pulls:rerunCheck of a job the MR\'s pipeline does not have answers an error and retries nothing', async (t) => {
  const { glab, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: MR14, name: 'no such job' });
  assert.deepEqual([r.ok === true, refusal(r).length > 0, glab.writes().length], [false, true, 0], JSON.stringify(r));
});

test('#230 a retry glab refuses (403) answers { error }, never ok, and never throws', async (t) => {
  const { api, projectId } = await setup(t, { denied: '403 Forbidden (POST https://gitlab.com/api/v4/projects/acme%2Fshop/jobs/9141/retry)' });
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: MR14, name: 'lint' });
  assert.deepEqual([r.ok === true, r.thrown ?? null, /forbidden|permission/i.test(String(r.error ?? ''))], [false, null, true], JSON.stringify(r));
});

test('#230 pulls:fixRun on an open GitLab MR starts a fix run on its source branch, with the failed job\'s log and the MR', async (t) => {
  const { r, starts, start } = await fixRunOnMr(t, 14, 'lint');
  const inputs = start.inputs || {};
  const task = String(inputs.task || '');
  const onBranch = Object.entries(inputs).filter(([k, v]) => /branch/i.test(k) && v === 'renovate/electron').map(([k]) => k);
  assert.deepEqual(
    [Boolean(r.runId), starts.length, onBranch.length > 0, task.includes('lint'), task.includes('no-unused-vars'), task.includes(MR14), inputs.mode === 'local'],
    [true, 1, true, true, true, true, false], JSON.stringify([r, inputs]),
  );
});

test('#230 pulls:fixRun on a fork\'s GitLab MR (its branch is not in the project) is refused and starts nothing', async (t) => {
  const { r, starts } = await fixRunOnMr(t, 14, 'lint', { fork: 14 });
  assert.deepEqual([r.runId ?? null, refusal(r).length > 0, starts.length], [null, true, 0], JSON.stringify(r));
});

for (const [iid, state] of [[21, 'merged'], [31, 'closed']]) {
  test(`#230 pulls:fixRun on a ${state} GitLab MR is refused, saying it is ${state}, and starts nothing`, async (t) => {
    const { r, starts } = await fixRunOnMr(t, iid, 'lint');
    assert.deepEqual([r.runId ?? null, new RegExp(state, 'i').test(refusal(r)), starts.length], [null, true, 0], JSON.stringify(r));
  });
}

test('#230 pulls:fixRun on a GitLab job that passed is refused and starts nothing', async (t) => {
  const { r, starts } = await fixRunOnMr(t, 14, 'test');
  assert.deepEqual([r.runId ?? null, refusal(r).length > 0, starts.length], [null, true, 0], JSON.stringify(r));
});
