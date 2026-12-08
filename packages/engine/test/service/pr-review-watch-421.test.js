// #421 the PR review service area's watcher (packages/engine/service/areas/pr-review.js), tick by tick:
// - start: a person's open PR starts one pr-review run per head commit, reviewed against the PR's own base branch and
//   with its title; a PR whose files cannot be read starts nothing and is tried again on the next poll; UI files and a
//   linked issue with a design frame give the run `ui`, the issue's text and the frame downloaded into the run's
//   evidence/mockups/;
// - post: nothing is posted while the run runs; the record's status changes only once the review is on the PR
//   (approved, or `commented` when the platform took it only as a comment); a failed post is tried again on the next
//   ticks (GitLab's `pending` part given back) and the record is `failed` after 3 attempts.
// Seams: the area on a ctx whose platform-facing functions are fakes (prReviewFacts, startWorkflowRun, postPrReview),
// the platform's PR list (run-pr.js listPulls, the gh/glab read) and fetch replaced for the test, the timers mocked,
// the run's events.jsonl and the area's state file in a scratch workspace. CRAFTORIO_SIMULATION_ONLY is lifted inside
// each test only (the area polls nothing under it) and put back after: no real platform, run or model is reached.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const workspace = require('../../domains/workspace/workspace');
const projects = require('../../domains/project/projects');
const runPr = require('../../domains/run/run-pr');
const loadArea = () => require('../../service/areas/pr-review');

const URL = 'https://github.com/acme/app/pull/7';
const TICK = 60 * 1000;
const POLL = 5 * 60 * 1000;
const FRAME = 'https://example.com/frames/C1.png';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

const pull = (extra = {}) => ({ number: 7, url: URL, title: 'Show the PR count', author: 'maria', bot: false, runId: null, state: 'open', headSha: 'aaa111', base: 'develop', ...extra });
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

function setup(t, { pulls = [pull()], facts = () => ({ files: ['src/count.js', 'test/count.test.js'], body: 'Closes #12' }), post = async () => ({ ok: true, event: 'APPROVE' }), issues = [] } = {}) {
  const before = process.env.CRAFTORIO_SIMULATION_ONLY;
  delete process.env.CRAFTORIO_SIMULATION_ONLY;
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_SIMULATION_ONLY; else process.env.CRAFTORIO_SIMULATION_ONLY = before; });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-review-watch-421-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ws = workspace.setupWorkspace(path.join(dir, 'ws'), { persist: false });
  fs.mkdirSync(path.join(dir, 'repo'), { recursive: true });
  fs.writeFileSync(path.join(ws.projects, 'acme-app.json'), JSON.stringify({ name: 'acme-app', folder: path.join(dir, 'repo'), repo: 'https://github.com/acme/app', prReview: { enabled: true, threshold: 80, budget_usd: 2 } }));
  const project = projects.listProjects(ws.projects).find((p) => p.name === 'acme-app');
  fs.mkdirSync(ws.backlog, { recursive: true });
  if (issues.length) fs.writeFileSync(path.join(ws.backlog, `${project.id}.json`), JSON.stringify({ issues }));
  const list = { pulls };
  t.mock.method(runPr, 'listPulls', async () => [{ projectId: project.id, pulls: list.pulls }]);
  const started = [];
  const posts = [];
  const runsDir = path.join(dir, 'runs');
  const ctx = {
    ws,
    budgetBlock: () => null,
    slotProblem: () => '',
    prReviewFacts: async (a) => facts(a),
    startWorkflowRun: async (a) => {
      started.push(a);
      const runId = `run-${started.length}`;
      const runDir = path.join(runsDir, runId);
      fs.mkdirSync(runDir, { recursive: true });
      return { runId, runDir };
    },
    runFolder: (runId) => path.join(runsDir, runId),
    postPrReview: async (a) => { posts.push(JSON.parse(JSON.stringify(a))); return post(a, posts.length); },
  };
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const area = loadArea()(ctx);
  t.after(() => area.stopPrReviews());
  area.watchPrReviews();
  const tick = async (ms = TICK) => { t.mock.timers.tick(ms); await flush(); };
  const state = () => { try { return JSON.parse(fs.readFileSync(path.join(ws.backlog, 'pr-review', `${project.id}.json`), 'utf8')); } catch { return null; } };
  // the run ends with the code review's output (events.jsonl as the engine writes it)
  const finish = (runId, output) => fs.writeFileSync(path.join(runsDir, runId, 'events.jsonl'), [
    { type: 'workflow.started', ts: '2026-12-08T10:00:00Z', run_id: runId },
    { type: 'step.finished', ts: '2026-12-08T10:05:00Z', step_id: 'code_review', output },
    { type: 'workflow.finished', ts: '2026-12-08T10:06:00Z', status: 'completed' },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n');
  return { ws, area, started, posts, list, tick, state, finish, runsDir };
}

const CODE = { score: 90, summary: 'Looks good.', notes: [{ file: 'src/count.js', line: 12, severity: 'minor', description: 'Name it itemCount.' }] };

test('#421 a person\'s PR starts one review against its own base branch and title, and the same head never twice', async (t) => {
  const s = setup(t);
  await s.tick();
  assert.equal(s.started.length, 1);
  const inputs = s.started[0].inputs;
  assert.deepEqual([s.started[0].file, inputs.pr_url, inputs.head_sha, inputs.base_branch, inputs.pr_title], ['pr-review.yaml', URL, 'aaa111', 'develop', 'Show the PR count']);
  assert.equal(s.state()?.reviews?.[URL]?.status, 'running');
  await s.tick(POLL + TICK);
  assert.equal(s.started.length, 1);
  s.list.pulls = [pull({ headSha: 'bbb222' })];
  await s.tick(POLL + TICK);
  assert.deepEqual(s.started.map((a) => a.inputs.head_sha), ['aaa111', 'bbb222']);
});

test('#421 a PR whose files cannot be read starts no review and is tried again on the next poll', async (t) => {
  let files = [];
  const s = setup(t, { facts: () => ({ files, body: 'Closes #12' }) });
  await s.tick();
  assert.equal(s.started.length, 0);
  assert.equal(s.state()?.memory?.[URL] ?? null, null);
  files = ['src/count.js'];
  await s.tick(POLL + TICK);
  assert.equal(s.started.length, 1);
});

test('#421 UI files and a linked issue with a design frame: the run gets ui, the issue\'s text and the frame in evidence/mockups', async (t) => {
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async (url) => { fetched.push(String(url)); return new Response(PNG, { status: 200 }); });
  const issueBody = `The PRs count.\n\n![C1.png](${FRAME})`;
  const s = setup(t, {
    facts: () => ({ files: ['fronts/build/views/pulls/pulls-preview.js'], body: 'Closes #12, see the screenshot.' }),
    issues: [{ number: 12, title: 'PRs count', body: issueBody, state: 'open', labels: [] }],
  });
  await s.tick();
  assert.equal(s.started.length, 1);
  const inputs = s.started[0].inputs;
  assert.equal(inputs.ui, true);
  assert.match(String(inputs.issue), /\/issues\/12$/);
  assert.match(String(inputs.issue_body), /C1\.png/);
  assert.deepEqual(fetched, [FRAME]);
  const saved = path.join(s.runsDir, 'run-1', 'evidence', 'mockups', 'C1.png');
  assert.equal(fs.existsSync(saved) && fs.readFileSync(saved).equals(PNG), true);
});

test('#421 a bare "#12" in the PR description (no closing keyword) is the linked issue whose frames the run gets', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(PNG, { status: 200 }));
  const s = setup(t, {
    facts: () => ({ files: ['fronts/build/views/pulls/pulls-preview.js'], body: 'Part of #12, see the screenshot.' }),
    issues: [{ number: 12, title: 'PRs count', body: `![C1.png](${FRAME})`, state: 'open', labels: [] }],
  });
  await s.tick();
  assert.equal(s.started.length, 1);
  assert.match(String(s.started[0].inputs.issue), /\/issues\/12$/);
  assert.match(String(s.started[0].inputs.issue_body), /C1\.png/);
});

test('#421 an issue referenced only in the PR title ("(#12)") is the linked issue whose frames the run gets', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(PNG, { status: 200 }));
  const s = setup(t, {
    pulls: [pull({ title: 'Show the PR count (#12)' })],
    facts: () => ({ files: ['fronts/build/views/pulls/pulls-preview.js'], body: 'Adds the count badge.' }),
    issues: [{ number: 12, title: 'PRs count', body: `![C1.png](${FRAME})`, state: 'open', labels: [] }],
  });
  await s.tick();
  assert.equal(s.started.length, 1);
  assert.match(String(s.started[0].inputs.issue), /\/issues\/12$/);
  assert.match(String(s.started[0].inputs.issue_body), /C1\.png/);
});

test('#421 no UI file: the run gets ui false and no frame is downloaded', async (t) => {
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async (url) => { fetched.push(String(url)); return new Response(PNG, { status: 200 }); });
  const s = setup(t, { issues: [{ number: 12, title: 'PRs count', body: `![C1.png](${FRAME})`, state: 'open', labels: [] }] });
  await s.tick();
  assert.equal(s.started[0].inputs.ui, false);
  assert.deepEqual(fetched, []);
});

test('#421 the review is posted only once the run ended, and the status follows what the PR shows', async (t) => {
  const s = setup(t);
  await s.tick();
  await s.tick();
  assert.deepEqual([s.posts.length, s.state().reviews[URL].status], [0, 'running']);
  s.finish('run-1', CODE);
  await s.tick();
  assert.equal(s.posts.length, 1);
  assert.deepEqual([s.posts[0].url, s.posts[0].review.head, s.posts[0].review.score, s.posts[0].review.threshold], [URL, 'aaa111', 90, 80]);
  const r = s.state().reviews[URL];
  assert.deepEqual([r.status, r.score, r.posted], ['approved', 90, true]);
  await s.tick();
  assert.equal(s.posts.length, 1);
});

test('#421 a review the platform took only as a comment is recorded as commented', async (t) => {
  const s = setup(t, { post: async () => ({ ok: true, event: 'COMMENT' }) });
  await s.tick();
  s.finish('run-1', CODE);
  await s.tick();
  assert.equal(s.state().reviews[URL].status, 'commented');
});

test('#421 a failed post stays running and is tried again, failed after 3 attempts', async (t) => {
  const s = setup(t, { post: async () => ({ ok: false, error: 'HTTP 502' }) });
  await s.tick();
  s.finish('run-1', CODE);
  await s.tick();
  assert.deepEqual([s.posts.length, s.state().reviews[URL].status], [1, 'running']);
  await s.tick();
  assert.deepEqual([s.posts.length, s.state().reviews[URL].status], [2, 'running']);
  await s.tick();
  assert.deepEqual([s.posts.length, s.state().reviews[URL].status], [3, 'failed']);
  await s.tick();
  assert.equal(s.posts.length, 3);
});

test('#421 a GitLab post whose note failed gives its pending part back on the retry', async (t) => {
  const pending = { text: 'Craftorio review: score 90', event: 'APPROVE' };
  const s = setup(t, { post: async (_a, n) => (n === 1 ? { ok: false, error: 'HTTP 500', pending } : { ok: true, event: 'APPROVE' }) });
  await s.tick();
  s.finish('run-1', CODE);
  await s.tick();
  await s.tick();
  assert.equal(s.posts.length, 2);
  assert.deepEqual(s.posts[1].review.pending, pending);
  assert.equal(s.state().reviews[URL].status, 'approved');
});
