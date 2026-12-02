// #225 internals (the developer's tests, next to the acceptance tests of pulls-list-states-225.test.js): run-pr.js
// listPulls' paging over the platform's list when a filter gh cannot search leaves gaps (the cursor is an offset in
// gh's list, a short page reads again), the counts from the GraphQL totals (the list counted only as a fallback, and
// not at all with withCounts false), the commits counted by their own call, and github.js's list commands
// (closed = is:unmerged, the text in:title, a number never searched).
const test = require('node:test');
const assert = require('node:assert/strict');
const { listPulls } = require('../../domains/run/run-pr');
const github = require('../../../shared/platforms/github');

const REPO = 'https://github.com/acme/big';
const PROJECT = { id: 'big', repo: REPO };
const flag = (args, name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

// 10 merged PRs by people (100…91), then 5 by a bot (90…86), newest first: an author filter gh cannot search
const PULLS = Array.from({ length: 15 }, (_, i) => ({
  number: 100 - i, title: `PR ${100 - i}`, url: `${REPO}/pull/${100 - i}`, state: 'MERGED',
  author: i < 10 ? { login: 'ana', is_bot: false } : { login: 'app/renovate', is_bot: true },
  mergedAt: '2026-11-30T10:00:00Z', mergedBy: { login: 'ana' }, statusCheckRollup: [],
}));

function fake({ totals = null } = {}) {
  const calls = [];
  const reader = async (_cli, args = []) => {
    calls.push(args.join(' '));
    if (args[0] === 'pr' && args[1] === 'list' && flag(args, '--json') === 'state') return PULLS.map((p) => ({ state: p.state }));
    if (args[0] === 'pr' && args[1] === 'list') return PULLS.slice(0, Number(flag(args, '--limit')));
    if (args[1] === 'graphql' && args.some((a) => String(a).includes('commits{totalCount}'))) return [{ number: 95, commits: 7 }];
    if (args[1] === 'graphql') return totals || {};
    return {};
  };
  return { reader, calls };
}

test('#225 a filter that leaves gaps reads gh again until the page is full; the cursor is the offset in gh\'s list', async () => {
  const { reader, calls } = fake();
  const opts = { reader, hasCli: () => true, state: 'merged', filters: { author: 'bots' }, limit: 3 };
  const [first] = await listPulls([PROJECT], opts);
  const [second] = await listPulls([PROJECT], { ...opts, cursor: first.nextCursor });
  const lists = calls.filter((c) => c.startsWith('pr list') && !c.endsWith('--json state'));
  assert.deepEqual(
    [first.pulls.map((p) => p.number), first.nextCursor, second.pulls.map((p) => p.number), second.nextCursor, lists.length > 1],
    [[90, 89, 88], '13', [87, 86], null, true],
  );
});

test('#225 the counts come from the GraphQL totals when it answers them; the list is not counted then', async () => {
  const { reader, calls } = fake({ totals: { open: 12, merged: 340, closed: 51 } });
  const [big] = await listPulls([PROJECT], { reader, hasCli: () => true, state: 'merged', limit: 2 });
  assert.deepEqual([big.counts, calls.some((c) => c.endsWith('--json state'))], [{ open: 12, merged: 340, closed: 51 }, false]);
});

test('#225 withCounts false reads no counts (the default tab, the Home, Merge / Close)', async () => {
  const { reader, calls } = fake();
  const [big] = await listPulls([PROJECT], { reader, hasCli: () => true, withCounts: false });
  assert.deepEqual([big.counts, calls.some((c) => c.includes('graphql') && c.includes('totalCount}}') && !c.includes('commits')), calls.some((c) => c.endsWith('--json state'))], [null, false, false]);
});

test('#225 the page\'s commits are counted by their own GraphQL call (the list does not read commits)', async () => {
  const { reader } = fake();
  const [big] = await listPulls([PROJECT], { reader, hasCli: () => true, state: 'merged', filters: { author: 'bots' }, limit: 1, cursor: '12' });
  const [page] = await listPulls([PROJECT], { reader, hasCli: () => true, state: 'merged', limit: 1, cursor: '5' });
  assert.deepEqual([big.pulls.map((p) => [p.number, p.commits]), page.pulls.map((p) => [p.number, p.commits])], [[[88, null]], [[95, 7]]]);
});

test('#225 github: closed lists the unmerged ones, the text is searched in titles, a number is not searched, no commits field', () => {
  const closed = github.pullListCommand('acme/big', 31, { state: 'closed', search: 'in:title lodash' });
  const fields = flag(closed.args, '--json').split(',');
  assert.deepEqual(
    [flag(closed.args, '--search'), fields.includes('commits'),
      github.pullSearchTerms({ search: 'elec' }), github.pullSearchTerms({ search: '#12' }), github.pullSearchTerms({ review: 'approved', search: '12' })],
    ['is:unmerged in:title lodash', false, ['in:title', 'elec'], [], ['review:approved']],
  );
});

test('#225 github: parsePullTotals takes the three counts, null for anything else', () => {
  assert.deepEqual(
    [github.parsePullTotals({ open: 1, merged: 2, closed: 0 }), github.parsePullTotals({}), github.parsePullTotals([]), github.parsePullTotals({ open: 1, merged: null, closed: 0 })],
    [{ open: 1, merged: 2, closed: 0 }, null, null, null],
  );
});
