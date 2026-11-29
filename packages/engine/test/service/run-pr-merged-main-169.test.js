// #169 acceptance, written before the code: when the app records a run's PR as merged (the PR read through the
// service's PR cache, domains/run/run-pr.js prCache: state 'merged' with its `mergedCommit`), it fast-forwards the
// project's default branch under the rules of #137 (domains/project/default-branch-update.js updateDefaultBranch:
// fetch, then fast-forward only when simply behind, checked out and clean; anything else leaves the checkout as it is).
//
// Seam: the service (makeService), gh at its boundary (host.readPrJson). The run is an ended REAL run of the project
// written as the engine leaves it (its PR in a step's output); the read that records the merge is runs:prState
// ({ runId }), which goes through the same cache as the lists and the roadmap (ctx.refreshPr / withPrState). The
// project's folder is a real clone of a bare origin in a temp dir; the merge is a commit pushed to origin from a second
// clone, and the PR's mergeCommit is that commit.
//
// The contract assumed here (new in #169):
// - the first time the app reads a run's PR as merged, it calls updateDefaultBranch on the run's project's folder
//   (the run's summary.project_id). It may do so in the background after the read returns (the test waits for it).
// - a PR read open moves nothing; a dirty clone is left as it is.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeService } = require('./helpers');

const REPO = 'https://github.com/o/r';
const PR_URL = (n) => `${REPO}/pull/${n}`;
const OPEN = { state: 'OPEN', isDraft: false, mergeable: 'UNKNOWN', statusCheckRollup: [] };

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await pause(100);
  }
  return check();
}

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

// a bare origin, an upstream clone that pushes to it, the project's clone (main checked out, behind once advanced)
function clone(t) {
  const base = tmp(t, 'pr169-');
  const cfg = path.join(base, 'gitconfig');
  fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  const origin = path.join(base, 'origin.git');
  const upstream = path.join(base, 'upstream');
  const folder = path.join(base, 'project');
  git(base, 'init', '-q', '--bare', origin);
  git(base, 'clone', '-q', origin, upstream);
  fs.writeFileSync(path.join(upstream, 'a.txt'), 'one\n');
  git(upstream, 'add', '-A');
  git(upstream, 'commit', '-q', '--no-verify', '-m', 'first');
  git(upstream, 'push', '-q', 'origin', 'main');
  git(base, 'clone', '-q', origin, folder);
  const start = git(folder, 'rev-parse', 'HEAD');
  let n = 0;
  // a PR merged on the platform: a new commit on origin/main, its sha
  const advance = () => {
    fs.writeFileSync(path.join(upstream, `merged${++n}.txt`), `${n}\n`);
    git(upstream, 'add', '-A');
    git(upstream, 'commit', '-q', '--no-verify', '-m', `merged PR ${n}`);
    git(upstream, 'push', '-q', 'origin', 'main');
    return git(upstream, 'rev-parse', 'HEAD');
  };
  return { folder, start, advance, sha: (ref) => git(folder, 'rev-parse', ref) };
}

async function setup(t) {
  const answers = new Map(); // PR number → what gh answers
  // `gh pr view <n> --repo github.com/o/r --json ...`
  const readPrJson = async (cmd, args) => answers.get(String(args[2])) || OPEN;
  const { service, api } = makeService(t, { readPrJson });
  const ws = service.workspace();
  const repo = clone(t);
  const p = await api['projects:create']({ name: 'pr169', folder: repo.folder, repo: REPO });
  let seq = 0;
  // an ended real run of the project whose step opened PR #<number>
  function endedRun(number) {
    const runId = `20261129-1300${String(++seq).padStart(2, '0')}-pr169r${seq}`;
    const dir = path.join(ws.runs, runId);
    fs.mkdirSync(dir, { recursive: true });
    const [startedAt, finishedAt] = ['2026-11-29T12:00:00.000Z', '2026-11-29T12:30:00.000Z'];
    const summary = { run_id: runId, workflow: 'fixture-issue', project_id: p.id, status: 'success', mock: false, started_at: startedAt, finished_at: finishedAt, inputs: {}, sessions: [] };
    const lines = [
      { ts: startedAt, run_id: runId, type: 'workflow.started', workflow: 'fixture-issue', file: 'fixture-issue.yaml', project_id: p.id, inputs: {}, mock: false, run_dir: dir },
      { ts: finishedAt, run_id: runId, type: 'step.finished', step_id: 'pr_open', output: { pr_url: PR_URL(number), pr_number: number } },
      { ts: finishedAt, run_id: runId, type: 'workflow.finished', status: 'success', summary },
    ];
    fs.writeFileSync(path.join(dir, 'events.jsonl'), `${lines.map((e) => JSON.stringify(e)).join('\n')}\n`);
    fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary));
    return runId;
  }
  const merge = (number, oid) => answers.set(String(number), { state: 'MERGED', mergeCommit: { oid } });
  return { api, repo, endedRun, merge };
}

test('#169 main follows a merged run: reading its PR merged fast-forwards the project\'s default branch', async (t) => {
  const w = await setup(t);
  const merged = w.repo.advance();
  w.merge(7, merged);
  const runId = w.endedRun(7);
  const pr = await w.api['runs:prState']({ runId });
  assert.equal(pr.state, 'merged');
  assert.equal(pr.mergedCommit, merged);
  assert.equal(await until(() => w.repo.sha('main') === merged), true, 'the local main was fast-forwarded to the merged commit');
});

test('#169 a PR read open moves nothing; a merged one read after does', async (t) => {
  const w = await setup(t);
  const merged = w.repo.advance();
  const open = w.endedRun(8);
  assert.equal((await w.api['runs:prState']({ runId: open })).state, 'open');
  await pause(1500);
  assert.equal(w.repo.sha('main'), w.repo.start, 'an open PR does not move main');
  w.merge(9, merged);
  const done = w.endedRun(9);
  assert.equal((await w.api['runs:prState']({ runId: done })).state, 'merged');
  assert.equal(await until(() => w.repo.sha('main') === merged), true, 'the merged one does');
});

test('#169 a merged run on a dirty clone leaves main and the change as they are', async (t) => {
  const w = await setup(t);
  const merged = w.repo.advance();
  fs.writeFileSync(path.join(w.repo.folder, 'a.txt'), 'wip\n');
  w.merge(10, merged);
  const runId = w.endedRun(10);
  assert.equal((await w.api['runs:prState']({ runId })).state, 'merged');
  await pause(1500);
  assert.equal(w.repo.sha('main'), w.repo.start, 'main did not move');
  assert.equal(fs.readFileSync(path.join(w.repo.folder, 'a.txt'), 'utf8'), 'wip\n', 'the change is kept');
  // the same rules read origin: the update did run (fetch), so origin/main knows the merge
  assert.equal(await until(() => w.repo.sha('origin/main') === merged), true, 'origin/main was fetched');
});
