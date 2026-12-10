// #228 review actions from the PRs screen (service/channels/pulls.js, service/areas/pulls.js): comment on a PR, reply
// to a thread, resolve / unresolve it, submit a review (approve / request changes / comment) with the owner's draft,
// the review draft the app keeps per PR (in the workspace), and "send to the agents" (the run's fix round with the
// draft's agent comments). Acceptance tests, written before the code.
// Seams: the service on a scratch workspace (./helpers makeService; under the test runner every call is checked
// against the channel's schemas), or the runs + pulls areas on a small ctx over that workspace (as pr-fix-811.test.js:
// a live run is a fake entry of ctx.active, its prFixFromApp records what the engine would get); the platform's CLI
// through the host's readPrJson / runPrCommand (the fake gh of ../run/pulls-gh-fake-228.js records every call and
// tells the writes apart).
// The interface these tests assume (the developer implements it as named):
//   Write channels (each { projectId, url, … }; each resolves { ok: boolean, error?: string }, never reports ok on a
//   failed gh call; a gh refusal for permission (HTTP 403, "Resource not accessible by integration", "must have push
//   access") answers ok: false with an error that says the token / account lacks the permission, in words):
//   - pulls:comment       { projectId, url, body }            → a PR (issue) comment: `gh pr comment` or
//                                                              `gh api repos/{owner}/{repo}/issues/{n}/comments -X POST`
//   - pulls:reply         { projectId, url, threadId, body }  → GraphQL mutation addPullRequestReviewThreadReply
//   - pulls:resolveThread { projectId, url, threadId, resolved: boolean }
//                                                            → mutation resolveReviewThread (true) / unresolveReviewThread (false)
//   - pulls:submitReview  { projectId, url, event: approve | request_changes | comment, body }
//       → one review: `gh api repos/{owner}/{repo}/pulls/{n}/reviews -X POST` (fields with -f/-F, or a JSON file with
//         --input <file>) with event APPROVE | REQUEST_CHANGES | COMMENT, the body, and the draft's comments marked
//         `github` as the review's comments (path, line, body). After a successful post those comments leave the
//         draft (the `agent` ones stay); a failed post keeps them. Nothing to post (no `github` comment, no body,
//         event comment) → no gh call (a retry after a success posts nothing).
//   The draft (pulls:draft's schema, packages/engine/service/channels/pulls.js DRAFT: { comments: [{ path, line, body, to: agent | github }] }),
//   kept by the app per PR in the workspace folder (survives closing the screen and reloading the service):
//   - pulls:draft       { projectId, url }                                  → { comments: [{ id, path, line, body, to }] }
//   - pulls:draftAdd    { projectId, url, comment: { path, line, body, to } } → the draft (as pulls:draft), the comment with an id
//   - pulls:draftRemove { projectId, url, id }                               → the draft without that comment
//   Send to the agents:
//   - pulls:sendToAgents { projectId, url } → { queued: boolean, round?, error? }: the PR's run (the one that opened
//     it) waiting in its PR monitor gets its fix round through the existing path (run.prFixFromApp, pr-fix.js), its
//     prompt holding the draft's `agent` comments (body, path:line) and none of the `github` ones. A PR no run opened
//     is refused (queued: false with an error, or a client error) and nothing reaches a run.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const { makeService } = require('../service/helpers');
const { REPO, at, fakeGh, urlOf } = require('../run/pulls-gh-fake-228');

const RUN = '20261120-100000-review228';
const settle = (p) => Promise.resolve().then(() => p).then((r) => r ?? {}, (e) => ({ thrown: String(e?.message || e) }));
const eventOf = (sent) => (/event["']?\s*[:=]\s*["']?([A-Z_]+)/.exec(sent) || [])[1] || null;
const refusal = (r) => String(r.error ?? r.thrown ?? '');

// the service with one project on github.com/acme/shop and the fake gh behind the host's seams
async function setup(t, ghOpts = {}) {
  const gh = fakeGh(ghOpts);
  const { service, api } = makeService(t, { readPrJson: (cli, args) => gh.reader(cli, args), runPrCommand: (cli, args) => gh.runner(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pulls-review-228-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  return { gh, service, api, projectId: p.id };
}
const call = (api, channel, params) => settle(api[channel]?.(params));

// the runs + pulls areas on a small ctx over workspace `ws` (as pr-fix-811.test.js) → its channel caller
function areasOn(ws, gh) {
  const ctx = { ws, events: new EventEmitter(), host: { readPrJson: (cli, args) => gh.reader(cli, args), runPrCommand: (cli, args) => gh.runner(cli, args) } };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/pulls')(ctx));
  const channels = require('../../service/channels/pulls')(ctx);
  const send = (channel, params) => {
    const entry = channels.find((c) => c.channel === channel);
    return entry ? settle(entry.fn(params)) : Promise.resolve({ missing: channel });
  };
  return { ctx, send };
}

// a run that opened PR 11 and waits in its PR monitor (events in the workspace's runs, live in ctx.active)
function liveRunOn(ctx, projectId) {
  const runDir = path.join(ctx.ws.runs, RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const events = [
    { ts: at('10:00'), type: 'workflow.started', workflow: 'Fix', project_id: projectId, issues: [{ number: 902, title: 'The PRs count is lost' }], inputs: { mode: 'remote' }, mock: false, run_dir: runDir },
    { ts: at('10:19'), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: at('10:20'), type: 'step.finished', step_id: 'pr_open', duration_ms: 60000, output: { pr_url: urlOf(11), pr_number: 11 } },
    { ts: at('10:21'), type: 'step.started', step_id: 'pr_monitor', step_type: 'action' },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: RUN, ...e })).join('\n')}\n`);
  const asked = [];
  const card = { state: 'open', detail: 'open', head: 'bbb2222', requests: [], review: { status: 'changes_requested', by: ['bob'] } };
  ctx.active.set(RUN, {
    runId: RUN, projectId, mock: false, status: 'running', approvals: new Map(), prMonitor: 'pr_monitor',
    ctx: { inputs: { mode: 'remote' } }, pendingGates: () => [], displayNames: () => ({ steps: {} }), stop: () => {},
    prMonitorTarget: () => ({ stepId: 'pr_monitor', url: urlOf(11), card }),
    prFixFromApp: (a) => { asked.push(a); return { queued: true, round: asked.length }; },
  });
  return asked;
}

const AGENT_NOTE = { path: 'src/count.js', line: 3, body: 'Rename makeBadge to countBadge.', to: 'agent' };
const GH_NOTE_1 = { path: 'src/count.js', line: 12, body: 'Use a const here.', to: 'github' };
const GH_NOTE_2 = { path: 'src/badge.js', line: 4, body: 'This null check reads backwards.', to: 'github' };
const bodies = (draft) => (Array.isArray(draft?.comments) ? draft.comments : []).map((c) => c.body).sort();

// ---- each write call builds the right gh call (b) -------------------------------------------------------------

test('#228 pulls:comment posts one comment on the PR with the body', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:comment', { projectId, url: urlOf(11), body: 'Merging after the release.' });
  const w = gh.writes();
  assert.deepEqual(
    [r.ok, w.length, /\bpr comment\b|issues\/11\/comments/.test(w[0]?.sent || ''), (w[0]?.sent || '').includes('Merging after the release.')],
    [true, 1, true, true], JSON.stringify(r),
  );
});

test('#228 pulls:reply answers the thread with the addPullRequestReviewThreadReply mutation', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:reply', { projectId, url: urlOf(11), threadId: 'PRRT_T1', body: 'Done in bbb2222.' });
  const sent = gh.writes()[0]?.sent || '';
  assert.deepEqual(
    [r.ok, gh.writes().length, sent.includes('addPullRequestReviewThreadReply'), sent.includes('PRRT_T1'), sent.includes('Done in bbb2222.')],
    [true, 1, true, true, true], JSON.stringify(r),
  );
});

test('#228 pulls:resolveThread resolves the thread (resolveReviewThread)', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:resolveThread', { projectId, url: urlOf(11), threadId: 'PRRT_T1', resolved: true });
  const sent = gh.writes()[0]?.sent || '';
  assert.deepEqual([r.ok, gh.writes().length, /(^|[^n])resolveReviewThread/.test(sent), sent.includes('unresolveReviewThread'), sent.includes('PRRT_T1')], [true, 1, true, false, true], JSON.stringify(r));
});

test('#228 pulls:resolveThread with resolved false unresolves it (unresolveReviewThread)', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:resolveThread', { projectId, url: urlOf(11), threadId: 'PRRT_T2', resolved: false });
  const sent = gh.writes()[0]?.sent || '';
  assert.deepEqual([r.ok, gh.writes().length, sent.includes('unresolveReviewThread'), sent.includes('PRRT_T2')], [true, 1, true, true], JSON.stringify(r));
});

test('#228 pulls:submitReview approve posts one review with event APPROVE and the body on the PR\'s reviews', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: 'Ship it.' });
  const sent = gh.writes()[0]?.sent || '';
  assert.deepEqual([r.ok, gh.writes().length, sent.includes('pulls/11/reviews'), eventOf(sent), sent.includes('Ship it.')], [true, 1, true, 'APPROVE', true], JSON.stringify(r));
});

test('#228 pulls:submitReview request_changes posts event REQUEST_CHANGES', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'request_changes', body: 'The count is still lost.' });
  const sent = gh.writes()[0]?.sent || '';
  assert.deepEqual([r.ok, gh.writes().length, sent.includes('pulls/11/reviews'), eventOf(sent)], [true, 1, true, 'REQUEST_CHANGES'], JSON.stringify(r));
});

test('#228 pulls:submitReview comment posts event COMMENT', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: 'A question on the badge.' });
  const sent = gh.writes()[0]?.sent || '';
  assert.deepEqual([r.ok, gh.writes().length, sent.includes('pulls/11/reviews'), eventOf(sent)], [true, 1, true, 'COMMENT'], JSON.stringify(r));
});

// ---- refused for permission (c) -------------------------------------------------------------------------------

test('#228 a comment gh refuses with HTTP 403 is not reported as posted: the reason names the missing permission', async (t) => {
  const { api, projectId } = await setup(t, { denied: 'HTTP 403: Resource not accessible by integration (https://api.github.com/repos/acme/shop/issues/11/comments)' });
  const r = await call(api, 'pulls:comment', { projectId, url: urlOf(11), body: 'Merging after the release.' });
  assert.notEqual(r.ok, true, JSON.stringify(r));
  assert.match(refusal(r), /permission/i);
});

test('#228 a reply refused ("Resource not accessible by integration") says the token lacks the permission', async (t) => {
  const { api, projectId } = await setup(t, { denied: 'GraphQL: Resource not accessible by integration (addPullRequestReviewThreadReply)' });
  const r = await call(api, 'pulls:reply', { projectId, url: urlOf(11), threadId: 'PRRT_T1', body: 'Done.' });
  assert.notEqual(r.ok, true, JSON.stringify(r));
  assert.match(refusal(r), /permission/i);
});

test('#228 resolving refused ("must have push access") says the account lacks the permission', async (t) => {
  const { api, projectId } = await setup(t, { denied: 'GraphQL: eduardo must have push access to resolve review threads (resolveReviewThread)' });
  const r = await call(api, 'pulls:resolveThread', { projectId, url: urlOf(11), threadId: 'PRRT_T1', resolved: true });
  assert.notEqual(r.ok, true, JSON.stringify(r));
  assert.match(refusal(r), /permission/i);
});

test('#228 a review refused with HTTP 403 Forbidden is not reported as submitted: the reason names the permission', async (t) => {
  const { api, projectId } = await setup(t, { denied: 'gh: Forbidden (HTTP 403)' });
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: 'Ship it.' });
  assert.notEqual(r.ok, true, JSON.stringify(r));
  assert.match(refusal(r), /permission/i);
});

// ---- the draft store (d) --------------------------------------------------------------------------------------

test('#228 a draft comment is kept with its target (agent or github), its path and line, and an id', async (t) => {
  const { api, projectId } = await setup(t);
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: AGENT_NOTE });
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: GH_NOTE_1 });
  const d = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  const comments = (d.comments || []).map((c) => [c.path, c.line, c.body, c.to, typeof c.id === 'string' && c.id.length > 0]);
  assert.deepEqual(comments, [['src/count.js', 3, AGENT_NOTE.body, 'agent', true], ['src/count.js', 12, GH_NOTE_1.body, 'github', true]], JSON.stringify(d));
});

test('#228 the draft survives reloading the service: a fresh one on a copy of the workspace folder reads it', async (t) => {
  const { gh, service, projectId } = await setup(t);
  const first = areasOn(service.workspace(), gh);
  await first.send('pulls:draftAdd', { projectId, url: urlOf(11), comment: GH_NOTE_1 });
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'pulls-review-228-ws-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  fs.cpSync(service.workspace().root, copy, { recursive: true, filter: (src) => !/\.db(-wal|-shm|-journal)?$/.test(src) });
  const again = areasOn(setupWorkspace(copy, { persist: false }), gh);
  const d = await again.send('pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual(bodies(d), [GH_NOTE_1.body], JSON.stringify(d));
});

test('#228 each PR has its own draft', async (t) => {
  const { api, projectId } = await setup(t);
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: AGENT_NOTE });
  const other = await call(api, 'pulls:draft', { projectId, url: urlOf(14) });
  const own = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual([bodies(other), bodies(own)], [[], [AGENT_NOTE.body]], JSON.stringify([other, own]));
});

test('#228 a draft comment can be removed by its id', async (t) => {
  const { api, projectId } = await setup(t);
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: AGENT_NOTE });
  const d = await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: GH_NOTE_1 });
  const id = (d.comments || []).find((c) => c.body === AGENT_NOTE.body)?.id;
  await call(api, 'pulls:draftRemove', { projectId, url: urlOf(11), id });
  const after = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual(bodies(after), [GH_NOTE_1.body], JSON.stringify(after));
});

// ---- publishing the draft, once (e) ---------------------------------------------------------------------------

async function withDraft(t, ghOpts) {
  const s = await setup(t, ghOpts);
  for (const comment of [AGENT_NOTE, GH_NOTE_1, GH_NOTE_2]) await call(s.api, 'pulls:draftAdd', { projectId: s.projectId, url: urlOf(11), comment });
  return s;
}

test('#228 submitting the review posts the draft\'s github comments as one review, not the agents\' one', async (t) => {
  const { gh, api, projectId } = await withDraft(t);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  const w = gh.writes();
  const sent = w[0]?.sent || '';
  assert.deepEqual(
    [r.ok, w.length, sent.includes('pulls/11/reviews'), sent.includes(GH_NOTE_1.body), sent.includes(GH_NOTE_2.body), sent.includes(AGENT_NOTE.body)],
    [true, 1, true, true, true, false], JSON.stringify(r),
  );
});

test('#228 after a published review only the agents\' comment stays in the draft', async (t) => {
  const { api, projectId } = await withDraft(t);
  await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  const d = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual(bodies(d), [AGENT_NOTE.body], JSON.stringify(d));
});

test('#228 a retry after a successful publish posts nothing again', async (t) => {
  const { gh, api, projectId } = await withDraft(t);
  await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  assert.equal(gh.writes().length, 1, gh.writes().map((w) => w.sent).join('\n---\n'));
});

test('#228 a review with nothing to publish (no github comment, empty body, comment) says so and calls no gh', async (t) => {
  const { gh, api, projectId } = await setup(t);
  await call(api, 'pulls:draftAdd', { projectId, url: urlOf(11), comment: AGENT_NOTE });
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  const d = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual([r.ok, r.nothing, gh.writes().length, bodies(d)], [true, true, 0, [AGENT_NOTE.body]], JSON.stringify(r));
});

test('#228 an approve with an empty draft and no body is still posted (it is not "nothing to publish")', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'approve', body: '' });
  assert.deepEqual([r.ok, r.nothing === true, gh.writes().length, eventOf(gh.writes()[0]?.sent || '')], [true, false, 1, 'APPROVE'], JSON.stringify(r));
});

test('#228 a failed publish keeps the draft\'s github comments', async (t) => {
  const { api, projectId } = await withDraft(t, { denied: 'gh: Forbidden (HTTP 403)' });
  const r = await call(api, 'pulls:submitReview', { projectId, url: urlOf(11), event: 'comment', body: '' });
  const d = await call(api, 'pulls:draft', { projectId, url: urlOf(11) });
  assert.deepEqual([r.ok === true, bodies(d)], [false, [AGENT_NOTE.body, GH_NOTE_2.body, GH_NOTE_1.body].sort()], JSON.stringify([r, d]));
});

// ---- send to the agents (f) -----------------------------------------------------------------------------------

test('#228 send to the agents: the run that opened the PR gets one fix round with the agents\' comments only', async (t) => {
  const { gh, service, projectId } = await setup(t);
  const { ctx, send } = areasOn(service.workspace(), gh);
  const asked = liveRunOn(ctx, projectId);
  await send('pulls:draftAdd', { projectId, url: urlOf(11), comment: AGENT_NOTE });
  await send('pulls:draftAdd', { projectId, url: urlOf(11), comment: GH_NOTE_1 });
  const r = await send('pulls:sendToAgents', { projectId, url: urlOf(11) });
  const prompt = String(asked[0]?.prompt || '');
  assert.deepEqual(
    [r.queued, asked.length, prompt.includes(AGENT_NOTE.body), prompt.includes('src/count.js'), prompt.includes(GH_NOTE_1.body), gh.writes().length],
    [true, 1, true, true, false, 0], JSON.stringify(r),
  );
});

test('#228 send to the agents is refused for a PR no run opened, and no run gets anything', async (t) => {
  const { gh, service, projectId } = await setup(t);
  const { ctx, send } = areasOn(service.workspace(), gh);
  const asked = liveRunOn(ctx, projectId);
  await send('pulls:draftAdd', { projectId, url: urlOf(14), comment: AGENT_NOTE });
  const r = await send('pulls:sendToAgents', { projectId, url: urlOf(14) });
  assert.deepEqual([r.missing ?? null, r.queued === true, refusal(r).length > 0, asked.length], [null, false, true, 0], JSON.stringify(r));
});
