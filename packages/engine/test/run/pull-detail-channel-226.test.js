// #226 pulls:detail through the service, the cases the acceptance tests (pull-detail-226.test.js) leave out: a run's
// gates as the channel answers them (a withdrawn question is no gate, an open one is waiting and stays out of the
// timeline, a choice gate answered `changes` then `approve` is failed then approved), the refused arguments (a URL
// that is no PR → { error }, an unknown project → rejected) and a GitLab merge request (description, labels as text,
// author.username).
// Seams: the service on a scratch workspace (../service/helpers makeService), the platform's CLI through the host's
// readPrJson (a fake gh / glab), a run written to the workspace's runs (events.jsonl). Under the test runner every
// service call is also checked against the channel's schema.result.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');

const GH_REPO = 'https://github.com/acme/shop';
const GL_REPO = 'https://gitlab.com/acme/shop';
const RUN = '20261121-090000-gates226';
const at = (hhmm) => `2026-11-21T${hhmm}:00Z`;

// PR 21 on GitHub (opened by the run below), MR 5 on GitLab (glab mr view answers its whole JSON)
const PR21 = {
  number: 21, url: `${GH_REPO}/pull/21`, body: 'Closes #930.', labels: [{ name: 'feature' }], author: { login: 'eduardo' },
  createdAt: at('09:40'), commits: [], comments: [], reviews: [], latestReviews: [], statusCheckRollup: [],
};
const MR5 = {
  iid: 5, web_url: `${GL_REPO}/-/merge_requests/5`, title: 'Add the export', description: 'Adds the CSV export.',
  labels: ['feature', 'backend'], author: { username: 'maria', name: 'Maria' }, created_at: at('08:30'), state: 'opened',
};

function reader(cli, args = []) {
  const ref = String(args[2] || '');
  if (args[0] === 'pr' && args[1] === 'view' && /21\/?$/.test(ref)) return Promise.resolve(PR21);
  if (args[0] === 'mr' && args[1] === 'view' && /5\/?$/.test(ref)) return Promise.resolve(MR5);
  if (args[0] === 'pr' || args[0] === 'mr') return Promise.reject(new Error(`${cli}: not found`));
  return Promise.resolve({});
}

// a run of the Feature workflow (issue #930) that opened PR 21; its gates: `plan` withdrawn, `review` answered
// `changes` by eduardo at 09:20 then asked again and answered `approve` by ana at 09:30, `deploy` still open
function writeRun(ws, projectId) {
  const runDir = path.join(ws.runs, RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const events = [
    { ts: at('09:00'), type: 'workflow.started', workflow: 'Feature', project_id: projectId, issues: [{ number: 930, title: 'Export' }], inputs: { mode: 'remote' }, mock: false, run_dir: runDir },
    { ts: at('09:05'), type: 'approval.requested', approval_id: 'plan', step_id: 'plan', message: 'Approve the plan?' },
    { ts: at('09:06'), type: 'approval.resolved', approval_id: 'plan', step_id: 'plan', withdrawn: true },
    { ts: at('09:10'), type: 'approval.requested', approval_id: 'review-1', step_id: 'review', message: 'Validate?', choices: [{ id: 'approve' }, { id: 'changes' }] },
    { ts: at('09:20'), type: 'approval.resolved', approval_id: 'review-1', step_id: 'review', choice: 'changes', by: 'eduardo' },
    { ts: at('09:25'), type: 'approval.requested', approval_id: 'review-2', step_id: 'review', message: 'Validate?', choices: [{ id: 'approve' }, { id: 'changes' }] },
    { ts: at('09:30'), type: 'approval.resolved', approval_id: 'review-2', step_id: 'review', choice: 'approve', by: 'ana' },
    { ts: at('09:39'), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: at('09:40'), type: 'step.finished', step_id: 'pr_open', duration_ms: 60000, output: { pr_url: PR21.url, pr_number: 21 } },
    { ts: at('09:50'), type: 'approval.requested', approval_id: 'deploy', step_id: 'deploy', message: 'Deploy?' },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: RUN, ...e })).join('\n')}\n`);
}

async function setup(t, repo = GH_REPO) {
  const { service, api } = makeService(t, { readPrJson: (cli, args) => reader(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pull-detail-channel-226-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo });
  writeRun(service.workspace(), p.id);
  return { api, projectId: p.id };
}

test('#226 a run\'s gates through the channel: a withdrawn question is no gate, a choice gate refused then approved, an open one waiting', async (t) => {
  const { api, projectId } = await setup(t);
  const d = await api['pulls:detail']({ projectId, url: PR21.url });
  const gates = (d?.run?.gates || []).map((g) => [g.name, g.status, g.by ?? null]);
  assert.deepEqual(gates, [['review', 'failed', 'eduardo'], ['review', 'approved', 'ana'], ['deploy', 'waiting', null]]);
});

test('#226 the timeline holds the answered gates with their status, not the withdrawn or the open one', async (t) => {
  const { api, projectId } = await setup(t);
  const d = await api['pulls:detail']({ projectId, url: PR21.url });
  const gates = (d?.timeline || []).filter((e) => e.kind === 'gate').map((e) => [e.name, e.status, e.actor]);
  assert.deepEqual(gates, [['review', 'failed', 'eduardo'], ['review', 'approved', 'ana']]);
});

test('#226 a URL that is no pull request answers an error that says so', async (t) => {
  const { api, projectId } = await setup(t);
  const d = await api['pulls:detail']({ projectId, url: `${GH_REPO}/issues/21` });
  assert.equal(typeof d?.error, 'string');
  assert.match(d.error, /not a pull/i);
});

test('#226 a project that does not exist is refused', async (t) => {
  const { api } = await setup(t);
  await assert.rejects(api['pulls:detail']({ projectId: 'no-such-project', url: PR21.url }), /does not exist/);
});

test('#226 a GitLab merge request: its description, its labels (text) and its author by username, no run', async (t) => {
  const { api, projectId } = await setup(t, GL_REPO);
  const d = await api['pulls:detail']({ projectId, url: MR5.web_url });
  const opened = (d?.timeline || []).find((e) => e.kind === 'opened') || {};
  assert.deepEqual([d?.error ?? null, d?.body, d?.labels, d?.run ?? null, opened.actor], [null, 'Adds the CSV export.', ['feature', 'backend'], null, 'maria']);
});
