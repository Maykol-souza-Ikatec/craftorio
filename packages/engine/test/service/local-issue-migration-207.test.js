// #207 acceptance, written before the code: the local issues saved before #207 (numbered like platform issues, open
// and closed) get their local identity, and the roadmap items and run records pointing to them follow.
// Fixture: what the bug left in a workspace: the Security tab filed local #204 (open, private) and #206 (closed:
// its run merged), GitHub then gave #204 to a PR and #206 to an issue (synced). The roadmap has a planned item
// for local #204 and a done item for local #206 whose run record names `{ number: 206, url: '' }`.
// Assumed seam: the migration happens when the service opens the workspace or, at the latest, on the first read
// (backlog:get, roadmap:get, runs:list): the files are written while no service has the workspace open, then a fresh
// service opens it, so either place works. Display: "L-<n>" for a local issue, "#<n>" for a platform one, read
// through the run title rule (run-pr.js defaultTitle; runs:list's title).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createService } = require('../../service');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const { defaultTitle } = require('../../domains/run/run-pr');

const REPO = 'https://github.com/o/r';
const RUN_ID = '20261110-100000-ab207cd0';
const SECRET = 'Private: token printed in logs';
const DONE = 'Private: session id in the URL';
const shown = (issue) => String(defaultTitle({ issues: [issue] }) || '');
const head = (issue) => shown(issue).split(' ')[0];

function harness(t) {
  const closers = [];
  const folders = [];
  t.after(() => {
    for (const close of closers) close();
    for (const f of folders) fs.rmSync(f, { recursive: true, force: true });
  });
  const tmp = (prefix) => { const f = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); folders.push(f); return f; };
  function openService(dir) {
    const service = createService({ host: { trashItem: async () => {}, appVersion: '9.9.9', isPackaged: false, cliHome: tmp('local-ids-207-cli-') } });
    let open = true;
    const close = () => { if (open) { open = false; service.shutdown(); } };
    closers.push(close);
    service.setWorkspace(setupWorkspace(dir, { persist: false }));
    return { api: service.api, close, workspace: () => service.workspace() };
  }
  return { tmp, openService };
}

const localIssue = (number, title, state, extra = {}) => ({
  number, title, state, labels: [{ name: 'security', color: null }], url: null, local: true, author: null, assignees: [],
  body: `${title}: details`, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z', tasks: { done: 0, total: 0 }, ...extra,
});
const copyOf = (number, title) => ({ number, url: '', title, body: `${title}: details`, labels: [{ name: 'security', color: null }], updatedAt: '2026-11-01T10:00:00.000Z', knownPullRequests: [] });
const platformIssue = (number, title) => ({ number, title, state: 'open', url: `${REPO}/issues/${number}`, body: 'Platform text', labels: [], assignees: [], tasks: { done: 0, total: 0 }, updatedAt: '2026-11-20T10:00:00Z', pullRequests: [] });

async function oldWorkspace(t) {
  process.env.CRAFTORIO_SIMULATION_ONLY = '1';
  const { tmp, openService } = harness(t);
  const dir = tmp('local-ids-207-ws-');
  const first = openService(dir);
  const ws = first.workspace();
  const p = await first.api['projects:create']({ name: 'demo', folder: tmp('local-ids-207-project-') });
  first.close();

  fs.mkdirSync(ws.backlog, { recursive: true });
  // the local issues as local-backlog.js wrote them before #207
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.local-issues.json`), JSON.stringify({ projectId: p.id, issues: [
    localIssue(204, SECRET, 'open'),
    localIssue(206, DONE, 'closed', { closedAt: '2026-11-05T10:00:00.000Z', closedBy: { runId: RUN_ID, commit: 'abc1234' } }),
  ] }, null, 2));
  // the synced cache: the platform's #205 and #206 (its PR #204 is not an issue)
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({
    projectId: p.id, platform: 'github', repo: REPO, syncedAt: '2026-11-20T10:00:00Z',
    issues: [platformIssue(206, 'Platform: dark mode'), { ...platformIssue(205, 'Platform: export CSV'), pullRequests: [{ number: 204, title: 'Export CSV (#205)', url: `${REPO}/pull/204`, draft: false }] }],
    epics: [],
  }, null, 2));
  // the roadmap: a planned item for local #204, a done item for local #206 with its run
  const item = (id, n, title, extra) => ({
    id, workflow: 'security-fix.yaml', workflowName: 'Security fix', inputs: {}, mock: false, ...copyOf(n, title), issues: [copyOf(n, title)],
    status: 'planned', runId: null, runs: [], error: null, ...extra,
  });
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.roadmap.json`), JSON.stringify({
    state: 'planned', simulated: false, error: null, pausedBy: null, scope: null, updatedAt: '2026-11-20T10:00:00.000Z',
    stages: [{ id: 'stage-207a', name: 'Security', note: '', items: [
      item('item-207done', 206, DONE, { status: 'done', runId: RUN_ID, runs: [RUN_ID] }),
      item('item-207open', 204, SECRET),
    ] }],
  }, null, 2));
  // the run record of local #206
  const runDir = path.join(ws.runs, RUN_ID);
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${JSON.stringify({
    ts: '2026-11-05T09:00:00.000Z', type: 'workflow.started', run_id: RUN_ID, workflow: 'Security fix', file: 'security-fix.yaml',
    project_id: p.id, issues: [{ number: 206, url: '', title: DONE, updatedAt: '2026-11-01T10:00:00.000Z' }], inputs: { task: DONE }, mock: false,
  })}\n`);
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify({
    run_id: RUN_ID, workflow: 'Security fix', status: 'success', started_at: '2026-11-05T09:00:00.000Z', finished_at: '2026-11-05T10:00:00.000Z',
    duration_ms: 3600000, sessions: [], project_id: p.id, mock: false, inputs: { task: DONE },
    issues: [{ number: 206, url: '', title: DONE, updatedAt: '2026-11-01T10:00:00.000Z' }],
  }));

  const again = openService(dir);
  return { api: again.api, p };
}

const byTitle = (issues, title) => issues.find((i) => i.title === title);

test('#207 migration: the local issues saved before #207, open and done, get local labels; the platform\'s #206 keeps #206', async (t) => {
  const { api, p } = await oldWorkspace(t);
  const issues = (await api['backlog:get']({ projectId: p.id }))?.issues || [];
  assert.match(head(byTitle(issues, SECRET)), /^L-\d+$/);
  assert.match(head(byTitle(issues, DONE)), /^L-\d+$/);
  assert.equal(byTitle(issues, DONE)?.state, 'closed', 'the done issue stays closed');
  assert.notEqual(head(byTitle(issues, SECRET)), head(byTitle(issues, DONE)));
  assert.equal(head(byTitle(issues, 'Platform: dark mode')), '#206');
  assert.equal(new Set(issues.map(head)).size, issues.length, 'no label names two issues');
});

test('#207 migration: the roadmap items of the local issues follow them (same label as the backlog, no platform text)', async (t) => {
  const { api, p } = await oldWorkspace(t);
  const issues = (await api['backlog:get']({ projectId: p.id }))?.issues || [];
  const r = await api['roadmap:get']({ projectId: p.id });
  const items = (r?.stages || []).flatMap((s) => s.items || []);
  const issueOfItem = (id) => (items.find((x) => x.id === id)?.issues || [])[0] || {};
  const open = issueOfItem('item-207open');
  const done = issueOfItem('item-207done');
  assert.equal(shown(open), shown(byTitle(issues, SECRET)));
  assert.equal(shown(done), shown(byTitle(issues, DONE)));
  assert.match(shown(done), /^L-\d+ /);
  assert.equal(Boolean(done.url), false, 'the done item is not the platform\'s #206');
  assert.equal(done.title, DONE);
});

test('#207 migration: the run record follows its local issue: title as its roadmap item, linked to it and not to the platform\'s #206', async (t) => {
  const { api, p } = await oldWorkspace(t);
  const listed = (await api['runs:list']({ ids: [RUN_ID] }))?.runs || [];
  assert.equal(listed.length, 1, 'the run is listed');
  const data = await api['backlog:get']({ projectId: p.id });
  const issues = data?.issues || [];
  assert.equal(String(listed[0].title), shown(byTitle(issues, DONE)), 'the run list names the local issue');
  assert.match(String(listed[0].title), /^L-\d+ /);
  const runsOf = (issue) => (issue?.runs || []).map((x) => x.runId);
  assert.deepEqual(runsOf(byTitle(issues, DONE)), [RUN_ID]);
  assert.deepEqual(runsOf(byTitle(issues, 'Platform: dark mode')), []);
});
