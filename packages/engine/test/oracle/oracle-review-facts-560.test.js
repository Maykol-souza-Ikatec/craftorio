// #560 (review round 2): the facts of a finished run's review are the run's own commits and changed
// files, read by git (packages/engine/service/areas/oracle.js reviewFacts): after a rebase onto a base that
// moved during the run, the range starts at the base's tip right before the local merge (worktree.merged
// base_commit), so another run's commit is never counted; with no readable range, rangeRead is false.
// Seam: the `reviewFacts` dependency the service hands to createOracle (its documented contract, oracle.js
// createOracle's docstring), captured when the service area builds its Oracle; a real git repository.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { execFileSync } = require('child_process');
const { setupWorkspace } = require('../../domains/workspace/workspace');
const oracle = require('../../domains/oracle/oracle');
const { repoFromTemplate } = require('../helpers/git-fixture');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const RUN = '20261210-120000-facts560';

// the service area's reviewFacts, as it is handed to the Oracle
function reviewFactsOf(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-facts-560-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ws = setupWorkspace(dir, { persist: false });
  const ctx = {
    ws,
    events: new EventEmitter(),
    liveRun: () => null,
    runIsLive: () => false,
    runAlive: () => false,
    runFolder: (runId) => {
      const f = path.join(ws.runs, path.basename(String(runId)));
      if (!fs.existsSync(path.join(f, 'events.jsonl'))) throw new Error(`Run not found: ${runId}`);
      return f;
    },
  };
  const create = oracle.createOracle;
  let deps = null;
  oracle.createOracle = (opts) => { deps = opts; return {}; };
  t.after(() => { oracle.createOracle = create; });
  require('../../service/areas/oracle')(ctx).oracleService();
  assert.equal(typeof deps?.reviewFacts, 'function', 'the service gives the Oracle its reviewFacts');
  return { reviewFacts: deps.reviewFacts, ws };
}

function writeEvents(ws, events) {
  const f = path.join(ws.runs, RUN);
  fs.mkdirSync(f, { recursive: true });
  fs.writeFileSync(path.join(f, 'events.jsonl'), `${events.map((e) => JSON.stringify(e)).join('\n')}\n`);
}

// main: base (A); the run's branch run-1 from A: "the run's own change" (run.txt); meanwhile main gets
// "another run's change" (other.txt, B); then run-1 is rebased onto B, as a local merge does
function movedBase(t) {
  const repo = repoFromTemplate(t);
  const start = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'checkout', '-q', '-b', 'run-1');
  fs.writeFileSync(path.join(repo, 'run.txt'), 'run\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', "feat: the run's own change");
  git(repo, 'checkout', '-q', 'main');
  fs.writeFileSync(path.join(repo, 'other.txt'), 'other\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', "feat: another run's change");
  const baseTip = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'checkout', '-q', 'run-1');
  git(repo, 'rebase', '-q', 'main');
  git(repo, 'checkout', '-q', 'main');
  return { repo, start, baseTip };
}

const summaryOf = (repo, start, worktree = {}) => ({
  run_id: RUN, workflow: 'feature', status: 'success', issues: [],
  worktree: { repo, commit: start, branch: 'run-1', removed: false, branch_deleted: false, ...worktree },
});

test('#560 reviewFacts: after a rebase onto a base that moved, only the run\'s own commits and files', async (t) => {
  const { reviewFacts, ws } = reviewFactsOf(t);
  const { repo, start, baseTip } = movedBase(t);
  writeEvents(ws, [{ type: 'worktree.merged', base_commit: baseTip }]);
  const facts = await reviewFacts(RUN, summaryOf(repo, start));
  assert.deepEqual(facts.commits.map((c) => c.subject), ["feat: the run's own change"]);
  assert.deepEqual(facts.changedFiles, ['run.txt']);
  assert.equal(facts.rangeRead, true);
});

test('#560 reviewFacts: a branch already deleted reads the range up to the local merge\'s commit', async (t) => {
  const { reviewFacts, ws } = reviewFactsOf(t);
  const { repo, start, baseTip } = movedBase(t);
  const merged = git(repo, 'rev-parse', 'run-1');
  git(repo, 'branch', '-q', '-D', 'run-1');
  writeEvents(ws, [{ type: 'worktree.merged', base_commit: baseTip }]);
  const facts = await reviewFacts(RUN, { ...summaryOf(repo, start, { branch_deleted: true }), local_merge: { branch: 'run-1', base: 'main', commit: merged } });
  assert.deepEqual(facts.commits.map((c) => c.subject), ["feat: the run's own change"]);
  assert.deepEqual(facts.changedFiles, ['run.txt']);
  assert.equal(facts.rangeRead, true);
});

for (const [label, worktree] of [['the branch deleted on the platform (a PR merged remotely)', {}], ['the branch marked deleted and no local merge', { branch_deleted: true }]]) test(`#560 reviewFacts: with no readable range (${label}), rangeRead is false and nothing is listed`, async (t) => {
  const { reviewFacts, ws } = reviewFactsOf(t);
  const { repo, start } = movedBase(t);
  git(repo, 'branch', '-q', '-D', 'run-1');
  writeEvents(ws, [{ type: 'workflow.started' }]);
  const facts = await reviewFacts(RUN, summaryOf(repo, start, worktree));
  assert.equal(facts.rangeRead, false);
  assert.deepEqual(facts.commits, []);
  assert.deepEqual(facts.changedFiles, []);
});
