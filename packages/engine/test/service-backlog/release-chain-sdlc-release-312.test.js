// #312: a release run that ended (the releases service's afterRelease) starts sdlc-release once per initiative
// of the documents' location whose `issues:` hold an issue of the release, with the version as input, from the
// release run's chain; a Hold, a run that failed after its tag, or a simulated run starts nothing; the release's
// issues are the recorded release's (found by its tag) when the run pushed none itself; a sdlc-release that
// cannot start is told to the owner. ctx.startWorkflowRun and ctx.notify are the service's boundaries (fakes here).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DONE = '2026-12-05-workflows-by-intent';
const OPEN = '2026-12-03-craftorio-docs';
const intent = (item, issues, extra = '') => `---\nitem: ${item}\nstage: building\nstatus: accepted\ndate: 2026-12-03\nissues: ${issues}\n${extra}---\n# Intent: Demo\n`;

// a project whose documents live in its own docs/work: DONE lists #11 and #12, OPEN #13 and #14, an
// issue-only item lists #21 in a plan.md; the history already has v1.8.0
function setup(t, { history = [], startFails = null } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'release-chain-312-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const ws = Object.fromEntries(['releases', 'backlog', 'runs', 'projects', 'discovery'].map((d) => [d, path.join(root, d)]));
  const folder = path.join(root, 'repo');
  for (const d of Object.values(ws)) fs.mkdirSync(d, { recursive: true });
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true }); fs.writeFileSync(path.join(folder, rel), text); };
  write(`docs/work/${DONE}/intent.md`, intent(DONE, '[o/r#11, o/r#12]'));
  write(`docs/work/${OPEN}/intent.md`, intent(OPEN, '[o/r#13, o/r#14]'));
  write('docs/work/2026-12-04-fix-only/plan.md', '---\nitem: 2026-12-04-fix-only\nissues: [o/r#21]\n---\n# Plan\n');
  fs.writeFileSync(path.join(ws.projects, 'p1.json'), JSON.stringify({ name: 'demo', folder }));
  fs.writeFileSync(path.join(ws.releases, 'p1.json'), JSON.stringify({
    releases: [{ version: 'v1.8.0', tag: 'v1.8.0', date: '2026-11-01T10:00:00.000Z', commit: 'c0', issues: [], runs: [], status: 'shipped' }, ...history],
    next: { notes: '' },
  }));
  const started = [];
  const notices = [];
  const ctx = {
    ws, active: new Map(), refreshLocal: async () => {},
    notify: (n) => { notices.push(n); },
    startWorkflowRun: async (opts) => {
      if (startFails) throw new Error(startFails);
      started.push(opts);
      return { runId: `sdlc-${started.length}` };
    },
  };
  const svc = require('../../service/areas/releases')(ctx);
  const end = ({ status = 'success', issues = [11, 12, 13], tag = 'v1.9.0', mock = false, release = true } = {}) => svc.afterRelease(
    { file: 'release.yaml', workflow: 'release', projectId: 'p1', runId: 'run-rel', mock, inputs: { version: '1.9.0', base_branch: 'main' } },
    { summary: {
      status, mock, finished_at: '2026-12-06T10:00:00.000Z', inputs: { version: '1.9.0' },
      steps: { version: { output: { version: '1.9.0' } } },
      ...(release ? { release: { tag, base: 'main', commit: 'commit-190', pushed: true, issues } } : {}),
    } },
  );
  return { end, started, notices };
}
const fileOf = (w) => String(w || '').split(/[\\/]/).pop();
const itemsOf = (started) => started.map((s) => s?.inputs?.item).sort();

test('#312 a shipped release starts sdlc-release once per initiative whose issues it holds, with the version', async (t) => {
  const { end, started } = setup(t);
  await end();
  assert.deepEqual(itemsOf(started), [OPEN, DONE].sort());
  assert.deepEqual(started.map((s) => [fileOf(s?.file), s?.inputs?.version]), [['sdlc-release.yaml', '1.9.0'], ['sdlc-release.yaml', '1.9.0']]);
});

test('#312 each chained sdlc-release gets the project and base branch, and comes from the release run', async (t) => {
  const { end, started } = setup(t);
  await end();
  const repo = started[0]?.inputs?.project_path;
  assert.equal(typeof repo === 'string' && repo.endsWith('repo'), true, `project_path is the project's folder: ${repo}`);
  assert.deepEqual(started.map((s) => [s?.inputs?.base_branch, s?.from?.run_id, s?.mock === true, s?.projectId]),
    [['main', 'run-rel', false, 'p1'], ['main', 'run-rel', false, 'p1']]);
});

test('#312 an issue-only item of the release chains nothing', async (t) => {
  const { end, started } = setup(t);
  await end({ issues: [21] });
  assert.deepEqual(itemsOf(started), []);
});

test('#312 a held release (cancelled, no tag) starts nothing', async (t) => {
  const { end, started } = setup(t);
  await end({ status: 'cancelled', release: false });
  assert.equal(started.length, 0);
});

test('#312 a release run that failed after pushing its tag starts nothing', async (t) => {
  const { end, started } = setup(t);
  await end({ status: 'failed' });
  assert.equal(started.length, 0);
});

test('#312 a simulated release run starts nothing', async (t) => {
  const { end, started } = setup(t);
  await end({ mock: true });
  assert.equal(started.length, 0);
});

test('#312 a Ship that pushed no commits chains by the issues of the release recorded for its tag', async (t) => {
  const recorded = { version: '1.9.0', tag: 'v1.9.0', date: '2026-12-06T09:00:00.000Z', commit: 'commit-190', issues: [{ number: 12, title: 'a' }, { number: 13, title: 'b' }], runs: [], status: 'shipped' };
  const { end, started } = setup(t, { history: [recorded] });
  await end({ issues: [] });
  assert.deepEqual(itemsOf(started), [OPEN, DONE].sort());
});

test('#312 a sdlc-release that cannot start is told to the owner, naming the item, on the release run', async (t) => {
  const { end, started, notices } = setup(t, { startFails: 'no free slot' });
  await end({ issues: [11, 12] });
  assert.equal(started.length, 0);
  const failed = notices.filter((n) => n?.event === 'failed');
  assert.equal(failed.length, 1, `one failure notice: ${JSON.stringify(notices.map((n) => n?.title))}`);
  assert.deepEqual([String(failed[0].title).includes(DONE), failed[0].target?.runId], [true, 'run-rel']);
});
