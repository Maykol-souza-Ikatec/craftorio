// #225 the PRs screen's states, counts and commits through the platform adapters (packages/shared/platforms/github.js,
// gitlab.js): the { cli, args } each command returns and the parsers of the CLI's JSON (no CLI runs here).
// The list itself (run-pr.js listPulls) is tested in packages/engine/test/run/pulls-list-states-225.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');

const github = () => require('../platforms/github');
const gitlab = () => require('../platforms/gitlab');

const after = (c, flag) => String(c?.args?.[c.args.indexOf(flag) + 1] ?? '');
const has = (c, flag) => (c?.args || []).includes(flag);

// ---- GitLab ---------------------------------------------------------------------------------------

test('#225 GitLab: each state is read with glab\'s own flag (open is the default, no flag)', () => {
  const flags = ['open', 'merged', 'closed'].map((state) => {
    const c = gitlab().pullListCommand('acme/app', 30, { state });
    return [c.cli, has(c, '--merged'), has(c, '--closed'), has(c, '--all')];
  });
  assert.deepEqual(flags, [['glab', false, false, false], ['glab', true, false, false], ['glab', false, true, false]]);
});

test('#225 GitLab: a page larger than the API\'s 100 asks for 100, a smaller one for its size', () => {
  const big = gitlab().pullListCommand('acme/app', 401, { state: 'closed' });
  const small = gitlab().pullListCommand('acme/app', 25, { state: 'closed' });
  assert.deepEqual([after(big, '--per-page'), after(small, '--per-page')], ['100', '25']);
});

test('#225 GitLab: the counts read every state\'s MRs, at most 100', () => {
  const c = gitlab().pullCountCommand('acme/app', 500);
  assert.deepEqual([c.cli, c.args.slice(0, 2), has(c, '--all'), after(c, '--per-page'), after(c, '--output')], ['glab', ['mr', 'list'], true, '100', 'json']);
});

test('#225 GitLab: the counts per state from the MRs (opened is open, locked counts as closed); not a list counts none', () => {
  const mrs = [{ state: 'opened' }, { state: 'opened' }, { state: 'merged' }, { state: 'closed' }, { state: 'locked' }];
  assert.deepEqual(
    [gitlab().parsePullCounts(mrs), gitlab().parsePullCounts({ message: '403 Forbidden' })],
    [{ open: 2, merged: 1, closed: 2 }, { open: 0, merged: 0, closed: 0 }],
  );
});

test('#225 GitLab: a merged MR says when and by whom; the list has no size, so commits and lines are unknown (null)', () => {
  const [merged, older] = gitlab().parsePulls([
    { iid: 7, title: 'Stacks', web_url: 'https://gitlab.com/acme/app/-/merge_requests/7', state: 'merged', author: { username: 'eduardo' },
      created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-30T10:00:00Z', merged_at: '2026-11-30T10:00:00Z', merged_by: { username: 'ana' }, closed_at: null },
    { iid: 8, title: 'Tabs', web_url: 'https://gitlab.com/acme/app/-/merge_requests/8', state: 'merged', author: { username: 'eduardo' },
      merged_at: '2026-11-29T10:00:00Z', merge_user: { username: 'bia' } },
  ]);
  assert.deepEqual(
    [merged.mergedAt, merged.mergedBy, merged.createdAt, merged.closedAt, merged.commits, merged.additions, older.mergedBy],
    ['2026-11-30T10:00:00Z', 'ana', '2026-11-20T10:00:00Z', null, null, null, 'bia'],
  );
});

// ---- GitHub ---------------------------------------------------------------------------------------

test('#225 GitHub: the Closed state searches the unmerged PRs only (gh\'s closed list holds the merged ones too)', () => {
  const closed = github().pullListCommand('acme/app', 30, { state: 'closed' });
  const merged = github().pullListCommand('acme/app', 30, { state: 'merged' });
  assert.deepEqual(
    [after(closed, '--state'), /is:unmerged/.test(after(closed, '--search')), after(merged, '--state'), /is:unmerged/.test(String(merged.args))],
    ['closed', true, 'merged', false],
  );
});

test('#225 GitHub: the list does not ask for the commits (too heavy for a page); they are counted apart', () => {
  const fields = after(github().pullListCommand('acme/app', 100, { state: 'open' }), '--json').split(',');
  const c = github().pullCommitsCommand({ host: 'github.com', path: 'acme/app' }, [11, 12]);
  const query = String(c?.args?.find((a) => String(a).startsWith('query=')) || '');
  assert.deepEqual(
    [fields.includes('commits'), c?.cli, /pullRequest\(number:11\)/.test(query), /pullRequest\(number:12\)/.test(query), github().pullCommitsCommand({ host: 'github.com', path: 'acme/app' }, [])],
    [false, 'gh', true, true, null],
  );
});

test('#225 GitHub: the commit counts keep the PRs answered with a number of commits, nothing else', () => {
  assert.deepEqual(
    [github().parsePullCommits([{ number: 11, commits: 3 }, { number: 12 }, null, { number: 'x', commits: 1 }]), github().parsePullCommits({})],
    [[{ number: 11, commits: 3 }], []],
  );
});

test('#225 GitHub: the totals per state are used when all three are counts, else null (the list is counted)', () => {
  assert.deepEqual(
    [github().parsePullTotals({ open: 5, merged: 300, closed: 2 }), github().parsePullTotals({}), github().parsePullTotals({ open: 5, merged: -1, closed: 2 }), github().parsePullTotals(null)],
    [{ open: 5, merged: 300, closed: 2 }, null, null, null],
  );
});

test('#225 GitHub: the counts of the list fallback, per state', () => {
  assert.deepEqual(
    github().parsePullCounts([{ state: 'OPEN' }, { state: 'MERGED' }, { state: 'MERGED' }, { state: 'CLOSED' }]),
    { open: 1, merged: 2, closed: 1 },
  );
});
