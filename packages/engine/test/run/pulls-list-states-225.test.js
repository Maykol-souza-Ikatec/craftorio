// #225 the PRs screen lists merged and closed PRs too, with filters, counts and paging (run-pr.js listPulls).
// Acceptance tests, written before the code; gh is the fake of ./pulls-gh-fake-225.js (its header lists the PRs).
// The contract is pulls:list's schema (packages/engine/service/channels/pulls.js, PULL and PROJECT_PULLS):
//   { projectId, repo, platform, counts: { open, merged, closed }, pulls: [Pull] }
//   Pull: { number, title, url, author, bot, draft, state: open | merged | closed, head, base, createdAt, updatedAt,
//           commits, changedFiles, additions, deletions, ci: { status, passed, total, failed }, review: { status, by },
//           conflicts: { status }, runId, stack, group, next: { key, ...params } }
// The interface these tests assume (where the contract is silent; the developer implements it as named):
//   listPulls(projects, { reader, runs, hasCli, state = 'open', filters = {}, cursor = null, limit })
//     → [{ projectId, platform, repo, error, reason, counts, pulls, groups, nextCursor }]
//   filters: { author: 'people' | 'bots', fromRun: true | false, ci: <ci.status>, review: <review.status>, search: text }
//   a merged PR: mergedAt (ISO) and mergedBy (login); a closed one: closedAt (ISO);
//   paging: `limit` PRs per page, `nextCursor` (null on the last page) handed back as `cursor` reads the next page;
//   a platform error (the rate limit) is the project's `error` (the message kept), never an empty list without one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { REPO, LIMITED_REPO, RUNS, fakeGh } = require('./pulls-gh-fake-225');

const load = () => require('../../domains/run/run-pr');
const SHOP = { id: 'shop', repo: REPO };
const LIMITED = { id: 'limited', repo: LIMITED_REPO };

async function listShop(opts = {}) {
  const { reader } = fakeGh();
  const [shop] = await load().listPulls([SHOP], { reader, runs: RUNS, hasCli: () => true, ...opts });
  return shop;
}
const numbers = (shop) => (shop?.pulls || []).map((p) => p.number).sort((a, b) => a - b);
const byNumber = (shop, n) => (shop?.pulls || []).find((p) => p.number === n) || {};

// ---- states (criterion 1) -----------------------------------------------------------------------

test('#225 an open PR carries the contract\'s fields: commits, files, lines, CI counts, bot, dates', async () => {
  const shop = await listShop({ state: 'open' });
  const p11 = byNumber(shop, 11);
  const p14 = byNumber(shop, 14);
  assert.deepEqual(
    [p11.state, p11.commits, p11.changedFiles, p11.additions, p11.deletions, p11.bot, p11.createdAt, p11.updatedAt, p11.runId,
      p14.bot, p14.ci?.status, p14.ci?.passed, p14.ci?.total, p14.ci?.failed],
    ['open', 3, 4, 38, 9, false, '2026-11-20T10:00:00Z', '2026-11-28T10:00:00Z', 'r11',
      true, 'failed', 1, 2, ['lint']],
  );
});

test('#225 the Merged state lists the merged PRs only, each with when and by whom', async () => {
  const shop = await listShop({ state: 'merged' });
  const p21 = byNumber(shop, 21);
  assert.deepEqual(
    [numbers(shop), p21.state, p21.mergedAt, p21.mergedBy, p21.next?.key, byNumber(shop, 22).mergedBy],
    [[21, 22, 23], 'merged', '2026-11-30T10:00:00Z', 'ana', 'merged', 'eduardo'],
  );
});

test('#225 the Closed state lists the PRs closed without merging (gh\'s closed list holds the merged ones too), with when', async () => {
  const shop = await listShop({ state: 'closed' });
  const p31 = byNumber(shop, 31);
  assert.deepEqual([numbers(shop), p31.state, p31.closedAt, p31.next?.key], [[31, 32], 'closed', '2026-11-29T09:00:00Z', 'closed']);
});

test('#225 counts: every state\'s answer counts the open, merged and closed PRs of the project', async () => {
  const open = await listShop({ state: 'open' });
  const mergedList = await listShop({ state: 'merged' });
  const expected = { open: 5, merged: 3, closed: 2 };
  assert.deepEqual([open.counts, mergedList.counts], [expected, expected]);
});

// ---- groups unchanged (criterion 3) -------------------------------------------------------------

test('#225 open PRs keep today\'s groups, and each one says its group and what it waits for (next)', async () => {
  const shop = await listShop({ state: 'open' });
  const sorted = (list) => (list || []).map((p) => p.number).sort((a, b) => a - b);
  const g = shop.groups || {};
  assert.deepEqual(
    [{ needYou: sorted(g.needYou), waiting: sorted(g.waiting), others: sorted(g.others) },
      [11, 12, 13, 14, 15].map((n) => [byNumber(shop, n).group, byNumber(shop, n).next?.key]),
      byNumber(shop, 14).next?.check],
    [{ needYou: [11, 12], waiting: [13], others: [14, 15] },
      [['needYou', 'ready'], ['needYou', 'changes'], ['waiting', 'ci'], ['others', 'check_failed'], ['others', 'draft']],
      'lint'],
  );
});

// ---- filters (criterion 2) ----------------------------------------------------------------------

test('#225 filter author: bots lists the bots\' PRs, people the others', async () => {
  const bots = await listShop({ state: 'open', filters: { author: 'bots' } });
  const people = await listShop({ state: 'open', filters: { author: 'people' } });
  assert.deepEqual([numbers(bots), numbers(people)], [[14], [11, 12, 13, 15]]);
});

test('#225 filter from a run: yes lists the runs\' PRs, no the PRs no run opened', async () => {
  const yes = await listShop({ state: 'open', filters: { fromRun: true } });
  const no = await listShop({ state: 'open', filters: { fromRun: false } });
  assert.deepEqual([numbers(yes), numbers(no)], [[11, 12, 13], [14, 15]]);
});

test('#225 filter CI: failed lists the PRs whose checks failed, running the ones still running', async () => {
  const bad = await listShop({ state: 'open', filters: { ci: 'failed' } });
  const run = await listShop({ state: 'open', filters: { ci: 'running' } });
  assert.deepEqual([numbers(bad), numbers(run)], [[14], [13]]);
});

test('#225 filter review: changes_requested lists the PRs a reviewer sent back', async () => {
  const shop = await listShop({ state: 'open', filters: { review: 'changes_requested' } });
  assert.deepEqual(numbers(shop), [12]);
});

test('#225 filter search: a word of the title finds its PR, in the chosen state', async () => {
  const open = await listShop({ state: 'open', filters: { search: 'electron' } });
  const closedList = await listShop({ state: 'closed', filters: { search: 'lodash' } });
  assert.deepEqual([numbers(open), numbers(closedList)], [[14], [32]]);
});

test('#225 a filter that matches nothing is an empty list with no error and no reason (the screen says no PR matches)', async () => {
  const shop = await listShop({ state: 'open', filters: { search: 'nothing-matches-this' } });
  assert.deepEqual([shop.pulls, shop.error, shop.reason], [[], null, null]);
});

// ---- paging and the platform's errors (criterion 4) ---------------------------------------------

test('#225 paging: the first page holds `limit` PRs and a cursor; the cursor reads the rest, the last page has none', async () => {
  const { reader } = fakeGh();
  const opts = { reader, runs: RUNS, hasCli: () => true, state: 'merged', limit: 2 };
  const [first] = await load().listPulls([SHOP], opts);
  const [second] = await load().listPulls([SHOP], { ...opts, cursor: first?.nextCursor });
  assert.deepEqual(
    [first?.pulls?.length, first?.nextCursor != null, [...numbers(first), ...numbers(second)].sort((a, b) => a - b), second?.nextCursor ?? null],
    [2, true, [21, 22, 23], null],
  );
});

test('#225 paging the Closed state: one PR a page, the pages hold the closed PRs only, never a merged one', async () => {
  const { reader } = fakeGh();
  const opts = { reader, runs: RUNS, hasCli: () => true, state: 'closed', limit: 1 };
  const [first] = await load().listPulls([SHOP], opts);
  const [second] = await load().listPulls([SHOP], { ...opts, cursor: first?.nextCursor });
  assert.deepEqual(
    [numbers(first), first?.nextCursor != null, numbers(second), second?.nextCursor ?? null],
    [[31], true, [32], null],
  );
});

test('#225 counts: a platform without the totals query still counts the PRs per state', async () => {
  const { reader } = fakeGh({ graphql: false });
  const [shop] = await load().listPulls([SHOP], { reader, runs: RUNS, hasCli: () => true, state: 'merged' });
  assert.deepEqual([shop?.counts, numbers(shop)], [{ open: 5, merged: 3, closed: 2 }, [21, 22, 23]]);
});

test('#225 commits: a PR whose commits cannot be counted has none (null), the list is still read', async () => {
  const { reader } = fakeGh({ graphql: false });
  const [shop] = await load().listPulls([SHOP], { reader, runs: RUNS, hasCli: () => true, state: 'open' });
  assert.deepEqual([byNumber(shop, 11).commits ?? null, byNumber(shop, 11).changedFiles, shop?.error], [null, 4, null]);
});

test('#225 the platform\'s rate limit is the project\'s error, not an empty list', async () => {
  const { reader } = fakeGh();
  const [limited] = await load().listPulls([LIMITED], { reader, runs: [], hasCli: () => true, state: 'merged' });
  assert.deepEqual([/rate limit/i.test(String(limited?.error)), limited?.reason ?? null], [true, null]);
});
