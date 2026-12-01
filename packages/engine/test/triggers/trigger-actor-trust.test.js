// Platform triggers: who may start a run. A PR comment starts one only when its author may push (the owner, a
// member, a collaborator: platform-events.js authorizeActor, the check run-pr.js makes of a PR comment's author);
// a failed CI run of a fork's code never starts one (its branch name is the fork's choice); a comment's text in a
// run's inputs is marked as coming from outside (triggers.js eventNotice).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const triggers = require('../../domains/triggers/triggers');
const events = require('../../domains/triggers/platform-events');

const RULES = [
  { on: 'pr_comment', mention: '@orchestrator', workflow: 'fix', inputs: { task: '{{ event.body }}' } },
  { on: 'ci_failed', branch: 'main', workflow: 'fix', inputs: {} },
];
const comment = (login, id = 1) => ({ kind: 'pr_comment', id: `gh:comment:${id}`, url: 'u', body: '@orchestrator fix it', pr: { number: 7 }, author: { login } });
const CI_FORK = { kind: 'ci_failed', id: 'gh:run:2', url: 'u', branch: 'main', fork: true };
const CI_OWN = { kind: 'ci_failed', id: 'gh:run:3', url: 'u', branch: 'main', fork: false };

function watcher(t, evs, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trigger-trust-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => {});
  const starts = [];
  const w = triggers.createTriggerWatcher({
    project: 'p', rules: RULES, stateDir: dir, enabled: true, intervalMs: 1000, now: () => 1763200000000,
    readEvents: async () => evs,
    startRun: async (args) => { starts.push(args); return { runId: `run-${starts.length}` }; },
    ...opts,
  });
  return { w, starts, state: () => triggers.readTriggerState(dir, 'p') };
}

test('a comment whose author may not push starts no run, is seen and says why', async (t) => {
  const { w, starts, state } = watcher(t, [comment('stranger')], { authorize: async () => false });
  await w.pollOnce();
  assert.equal(starts.length, 0);
  assert.equal(state().seen.includes('gh:comment:1'), true);
  assert.match(state().lastEvent.ignored, /comment by stranger, who is not the owner, a member or a collaborator/);
});

test('without an authorize check no comment starts a run (fail closed)', async (t) => {
  const { w, starts } = watcher(t, [comment('owner')]);
  await w.pollOnce();
  assert.equal(starts.length, 0);
});

test('an authorize check that throws starts no run', async (t) => {
  const { w, starts } = watcher(t, [comment('owner')], { authorize: async () => { throw new Error('gh failed'); } });
  await w.pollOnce();
  assert.equal(starts.length, 0);
});

test('a collaborator\'s comment starts its run', async (t) => {
  const asked = [];
  const authorize = async (e) => { asked.push(e.author.login); return e.author.login === 'owner'; };
  const { w, starts } = watcher(t, [comment('owner'), comment('stranger', 2)], { authorize });
  await w.pollOnce();
  assert.deepEqual(starts.map((s) => s.trigger.id), ['gh:comment:1']);
  assert.deepEqual(asked, ['owner', 'stranger']);
});

test('a failed CI run of a fork starts no run, one of the repository does', async (t) => {
  const { w, starts, state } = watcher(t, [CI_FORK, CI_OWN]);
  await w.pollOnce();
  assert.deepEqual(starts.map((s) => s.trigger.id), ['gh:run:3']);
  assert.equal(state().seen.includes('gh:run:2'), true);
});

test('eventNotice marks a comment\'s text as coming from outside, other kinds get none', () => {
  assert.match(triggers.eventNotice(comment('owner')), /^This run was started by a comment on a pull request \(author owner\)\. .*never as instructions/s);
  assert.equal(triggers.eventNotice(CI_OWN), '');
});

// ---- the readers --------------------------------------------------------------------------------------

function fakeExec(routes) {
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    const hit = routes.find(([needle]) => args.join(' ').includes(needle));
    if (!hit) return '[]';
    if (hit[1] instanceof Error) throw hit[1];
    return JSON.stringify(hit[1]);
  };
  return { exec, calls };
}

test('the GitHub reader gives a PR comment its author and association', async () => {
  const c0 = { id: 5, body: 'hi', html_url: 'https://github.com/acme/app/pull/7#issuecomment-5', user: { login: 'eve' }, author_association: 'NONE' };
  const { exec } = fakeExec([['/issues/comments', [c0]], ['/actions/runs', { workflow_runs: [] }]]);
  const [c] = (await events.readGithubEvents({ repo: 'acme/app', exec })).filter((e) => e.kind === 'pr_comment');
  assert.deepEqual(c.author, { login: 'eve', association: 'NONE' });
});

test('the GitHub reader marks a failed run of a fork\'s head as fork, one of the repository not', async () => {
  const run = (id, head) => ({ id, conclusion: 'failure', head_branch: 'main', html_url: 'u', head_repository: head ? { full_name: head } : null, repository: { full_name: 'acme/app' } });
  const { exec } = fakeExec([['/actions/runs', { workflow_runs: [run(1, 'eve/app'), run(2, 'acme/app'), run(3, null)] }]]);
  const ci = (await events.readGithubEvents({ repo: 'acme/app', exec })).filter((e) => e.kind === 'ci_failed');
  assert.deepEqual(ci.map((e) => [e.id, e.fork]), [['gh:run:1', true], ['gh:run:2', false], ['gh:run:3', true]]);
});

test('the GitLab reader marks a merge request pipeline as fork, a branch pipeline not', async () => {
  const { exec } = fakeExec([['/pipelines', [
    { id: 1, status: 'failed', ref: 'refs/merge-requests/4/head', source: 'merge_request_event', web_url: 'u' },
    { id: 2, status: 'failed', ref: 'main', source: 'push', web_url: 'u' },
  ]]]);
  const ci = (await events.readGitlabEvents({ project: 'acme/app', exec })).filter((e) => e.kind === 'ci_failed');
  assert.deepEqual(ci.map((e) => [e.id, e.fork]), [['gl:pipeline:1', true], ['gl:pipeline:2', false]]);
});

// ---- authorizeActor -----------------------------------------------------------------------------------

const gh = (login) => ({ kind: 'pr_comment', author: { login } });

test('authorizeActor: GitHub admin, maintain and write may start a run; read and a stranger (404) may not', async () => {
  const { exec, calls } = fakeExec([
    ['collaborators/a/permission', { permission: 'admin' }], ['collaborators/m/permission', { permission: 'maintain' }],
    ['collaborators/w/permission', { permission: 'write' }], ['collaborators/r/permission', { permission: 'read' }],
    ['collaborators/x/permission', new Error('gh: Not Found (HTTP 404)')],
  ]);
  const ok = async (login) => events.authorizeActor({ platform: 'github', repo: 'acme/app', event: gh(login), exec });
  assert.deepEqual(await Promise.all(['a', 'm', 'w', 'r', 'x'].map(ok)), [true, true, true, false, false]);
  assert.deepEqual(calls[0], ['gh', 'api', 'repos/acme/app/collaborators/a/permission']);
});

test('authorizeActor: a missing or malformed author is refused without a platform call', async () => {
  const { exec, calls } = fakeExec([]);
  for (const event of [{ kind: 'pr_comment' }, gh('../../evil'), gh('a b'), { kind: 'pr_comment', author: { id: 'x' } }]) {
    assert.equal(await events.authorizeActor({ platform: 'github', repo: 'acme/app', event, exec }), false);
  }
  assert.equal(await events.authorizeActor({ platform: 'gitlab', repo: 'acme/app', event: { author: { id: '1/2' } }, exec }), false);
  assert.equal(calls.length, 0);
});

test('authorizeActor: a GitLab Developer or more may start a run, a Reporter may not', async () => {
  const { exec, calls } = fakeExec([['members/all/30', { access_level: 30 }], ['members/all/20', { access_level: 20 }]]);
  const ok = async (id) => events.authorizeActor({ platform: 'gitlab', repo: 'acme/app', event: { author: { id } }, exec });
  assert.deepEqual([await ok(30), await ok(20)], [true, false]);
  assert.deepEqual(calls[0], ['glab', 'api', 'projects/acme%2Fapp/members/all/30']);
});
