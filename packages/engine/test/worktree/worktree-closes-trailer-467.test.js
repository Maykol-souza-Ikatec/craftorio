// #467: the engine guarantees `Closes #<n>` on a run's commits before they land on the local base. GitHub
// closes a run's issue on the push of <base> only when a pushed commit carries a closing keyword; that line
// was left to the agent (workflows/feature.yaml asks for it) and the history cleanup (#425) may drop it.
// In throwaway repositories (test/worktree-helpers.js).
//
// Seam (packages/engine/engine/worktree.js):
//   mergeLocally({ repo, dir, base, issues }) issues: the run's issue numbers. When no commit of base..branch
//   closes an issue (closing keywords, as local-push.js closedIssues reads them), its `Closes #<n>` line is
//   appended to the last commit's message before the base moves: no empty commit, idempotent, nothing done
//   when every issue is already closed by a commit or when the run has no issues.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { commit, fixture, git } = require('../worktree-helpers');

const load = () => require('../../engine/worktree');

// a Local run's worktree on its own branch feat/x, with no commit yet
async function runBranch(t) {
  const f = fixture(t);
  const dir = path.join(f.worktrees, 'run1');
  await load().prepareWorktree({ repo: f.repo, base: 'main', dir, remote: false });
  git(dir, 'switch', '-q', '-c', 'feat/x');
  return { ...f, dir };
}

const messages = (repo, range) => git(repo, 'log', '--format=%B%x1e', range).split('\x1e').map((m) => m.trim()).filter(Boolean);

test('#467 mergeLocally adds Closes #<n> to the last commit when no commit of the run closes its issue', async (t) => {
  const f = await runBranch(t);
  const main = git(f.repo, 'rev-parse', 'main');
  commit(f.dir, 'b.txt', 'b\n', 'fix(engine): add b (#467)');
  commit(f.dir, 'c.txt', 'c\n', 'test: cover c (#467)');
  await load().mergeLocally({ repo: f.repo, dir: f.dir, base: 'main', issues: [467] });
  const landed = messages(f.repo, `${main}..main`);
  assert.equal(landed.length, 2, 'no empty commit is added');
  assert.match(landed[0], /^test: cover c \(#467\)\n\nCloses #467$/);
  assert.equal(landed[1], 'fix(engine): add b (#467)');
});

test('#467 mergeLocally adds the trailer after the history cleanup squashed the messages without it', async (t) => {
  const f = await runBranch(t);
  const main = git(f.repo, 'rev-parse', 'main');
  commit(f.dir, 'b.txt', 'b\n', 'fix(engine): add b (#467)\n\nCloses #467');
  commit(f.dir, 'c.txt', 'c\n', 'wip');
  await load().cleanHistory({ dir: f.dir, base: 'main', commits: [{ message: 'fix(engine): add b and c (#467)' }] });
  await load().mergeLocally({ repo: f.repo, dir: f.dir, base: 'main', issues: [467] });
  assert.deepEqual(messages(f.repo, `${main}..main`), ['fix(engine): add b and c (#467)\n\nCloses #467']);
});

test('#467 mergeLocally adds one line per issue not closed yet, and leaves an issue a commit closes', async (t) => {
  const f = await runBranch(t);
  const main = git(f.repo, 'rev-parse', 'main');
  commit(f.dir, 'b.txt', 'b\n', 'fix(engine): add b (#467)\n\nFixes #12');
  commit(f.dir, 'c.txt', 'c\n', 'fix(engine): add c (#467)');
  await load().mergeLocally({ repo: f.repo, dir: f.dir, base: 'main', issues: [12, 467, 474] });
  const [last] = messages(f.repo, `${main}..main`);
  assert.equal(last, 'fix(engine): add c (#467)\n\nCloses #467\nCloses #474');
});

test('#467 mergeLocally leaves the commits as they are when a commit already closes the issue', async (t) => {
  const f = await runBranch(t);
  commit(f.dir, 'b.txt', 'b\n', 'fix(engine): add b (#467)\n\nCloses #467');
  const tip = commit(f.dir, 'c.txt', 'c\n', 'test: cover c (#467)');
  const r = await load().mergeLocally({ repo: f.repo, dir: f.dir, base: 'main', issues: [467] });
  assert.equal(r.commit, tip);
  assert.equal(git(f.repo, 'rev-parse', 'main'), tip);
});

test('#467 mergeLocally changes nothing for a run with no issues', async (t) => {
  const f = await runBranch(t);
  const tip = commit(f.dir, 'b.txt', 'b\n', 'fix(engine): add b');
  await load().mergeLocally({ repo: f.repo, dir: f.dir, base: 'main' });
  await load().mergeLocally({ repo: f.repo, dir: f.dir, base: 'main', issues: [] });
  assert.equal(git(f.repo, 'rev-parse', 'main'), tip);
});
