// #230 the MRs screen's list on GitLab (run-pr.js listPulls): the merge requests of a GitLab project by state (open,
// merged, closed), with the same filters, counts and groups as GitHub's PRs (#225 / #812), the contract of
// pulls:list's schema (packages/engine/service/channels/pulls.js, PROJECT_PULLS) with platform 'gitlab'. Acceptance tests, written before the code;
// glab is the fake of ./pulls-glab-fake-230.js (its header lists the MRs: open 11-16, merged 21-22, closed 31-32).
// The interface these tests assume (as pulls-list-states-225.test.js):
//   listPulls(projects, { reader, runs, hasCli, state, filters, cursor, limit })
//     → [{ projectId, platform, repo, error, reason, counts, pulls, groups, nextCursor }]
//   a GitLab MR's number is its iid, its url its web_url; GitLab's opened is the contract's open;
//   what GitLab's list does not say (commits, files, lines) is null, never an invented 0.
const test = require('node:test');
const assert = require('node:assert/strict');
const { REPO, LIMITED_REPO, RUNS, fakeGlab, urlOf } = require('./pulls-glab-fake-230');

const load = () => require('../../domains/run/run-pr');
const SHOP = { id: 'shop', repo: REPO };
const LIMITED = { id: 'limited', repo: LIMITED_REPO };

async function listShop(opts = {}) {
  const { reader } = fakeGlab();
  const [shop] = await load().listPulls([SHOP], { reader, runs: RUNS, hasCli: () => true, ...opts });
  return shop;
}
const numbers = (shop) => (shop?.pulls || []).map((p) => p.number).sort((a, b) => a - b);
const byNumber = (shop, n) => (shop?.pulls || []).find((p) => p.number === n) || {};

// ---- states (Parity) -----------------------------------------------------------------------------------------

test('#230 a GitLab project answers platform gitlab, its path, and its open MRs: number = iid, url = web_url, state open', async () => {
  const shop = await listShop({ state: 'open' });
  const p11 = byNumber(shop, 11);
  assert.deepEqual(
    [shop?.platform, shop?.repo, shop?.error ?? null, shop?.reason ?? null, numbers(shop), p11.url, p11.state, p11.title],
    ['gitlab', 'acme/shop', null, null, [11, 12, 13, 14, 15, 16], urlOf(11), 'open', 'Fix the MRs count'],
  );
});

test('#230 the Merged state lists the merged MRs only, each with when and by whom', async () => {
  const shop = await listShop({ state: 'merged' });
  const p21 = byNumber(shop, 21);
  assert.deepEqual(
    [numbers(shop), p21.state, Date.parse(p21.mergedAt), p21.mergedBy, p21.next?.key, byNumber(shop, 22).mergedBy],
    [[21, 22], 'merged', Date.parse('2026-11-30T10:00:00Z'), 'ana', 'merged', 'eduardo'],
  );
});

test('#230 the Closed state lists the MRs closed without merging, with when', async () => {
  const shop = await listShop({ state: 'closed' });
  const p31 = byNumber(shop, 31);
  assert.deepEqual([numbers(shop), p31.state, Date.parse(p31.closedAt), p31.next?.key], [[31, 32], 'closed', Date.parse('2026-11-29T09:00:00Z'), 'closed']);
});

test('#230 counts: every state\'s answer counts the project\'s open, merged and closed MRs', async () => {
  const open = await listShop({ state: 'open' });
  const mergedList = await listShop({ state: 'merged' });
  const expected = { open: 6, merged: 2, closed: 2 };
  assert.deepEqual([open?.counts, mergedList?.counts], [expected, expected]);
});

test('#230 an MR names the run that opened it; a bot\'s MR is flagged bot, a draft draft', async () => {
  const shop = await listShop({ state: 'open' });
  const [p11, p14, p15, p16] = [11, 14, 15, 16].map((n) => byNumber(shop, n));
  assert.deepEqual(
    [p11.runId, p11.bot, p11.draft, p14.runId ?? null, p14.bot, p14.author, p15.draft, p15.bot, p16.runId ?? null, p16.author],
    ['r11', false, false, null, true, 'renovate-bot', true, false, null, 'carol'],
  );
});

test('#230 what GitLab\'s list does not say (commits, files, lines) is null, never an invented 0', async () => {
  const shop = await listShop({ state: 'open' });
  const p11 = byNumber(shop, 11);
  assert.deepEqual([p11.commits ?? null, p11.changedFiles ?? null, p11.additions ?? null, p11.deletions ?? null], [null, null, null, null]);
});

test('#230 the CI line follows the MR\'s pipeline: failed (14), running (13), passed (11), none for a draft without one (15)', async () => {
  const shop = await listShop({ state: 'open' });
  assert.deepEqual([14, 13, 11, 15].map((n) => byNumber(shop, n).ci?.status), ['failed', 'running', 'passed', 'none']);
});

// ---- groups (Parity with #812) ---------------------------------------------------------------------------------

test('#230 open MRs keep the groups: a run\'s ready or sent-back MR needs you, a running pipeline waits, the rest are others', async () => {
  const shop = await listShop({ state: 'open' });
  const sorted = (list) => (list || []).map((p) => p.number).sort((a, b) => a - b);
  const g = shop?.groups || {};
  assert.deepEqual(
    [{ needYou: sorted(g.needYou), waiting: sorted(g.waiting), others: sorted(g.others) }, [11, 12, 13, 15].map((n) => byNumber(shop, n).next?.key)],
    [{ needYou: [11, 12], waiting: [13], others: [14, 15, 16] }, ['ready', 'changes', 'ci', 'draft']],
  );
});

// ---- filters (Parity with #225) --------------------------------------------------------------------------------

test('#230 filter author: bots lists the bots\' MRs, people the others', async () => {
  const bots = await listShop({ state: 'open', filters: { author: 'bots' } });
  const people = await listShop({ state: 'open', filters: { author: 'people' } });
  const closedBots = await listShop({ state: 'closed', filters: { author: 'bots' } });
  assert.deepEqual([numbers(bots), numbers(people), numbers(closedBots)], [[14], [11, 12, 13, 15, 16], [32]]);
});

test('#230 filter from a run: yes lists the runs\' MRs, no the MRs no run opened', async () => {
  const yes = await listShop({ state: 'open', filters: { fromRun: true } });
  const no = await listShop({ state: 'open', filters: { fromRun: false } });
  assert.deepEqual([numbers(yes), numbers(no)], [[11, 12, 13], [14, 15, 16]]);
});

test('#230 filter search: a word of the title finds its MR, in the chosen state', async () => {
  const open = await listShop({ state: 'open', filters: { search: 'electron' } });
  const closedList = await listShop({ state: 'closed', filters: { search: 'lodash' } });
  assert.deepEqual([numbers(open), numbers(closedList)], [[14], [32]]);
});

test('#230 filter CI and review: a failed pipeline lists 14, changes requested lists 12', async () => {
  const bad = await listShop({ state: 'open', filters: { ci: 'failed' } });
  const sentBack = await listShop({ state: 'open', filters: { review: 'changes_requested' } });
  assert.deepEqual([numbers(bad), numbers(sentBack)], [[14], [12]]);
});

// ---- paging and errors -----------------------------------------------------------------------------------------

test('#230 paging the Closed state: one MR a page, the cursor reads the next, never a merged one', async () => {
  const { reader } = fakeGlab();
  const opts = { reader, runs: RUNS, hasCli: () => true, state: 'closed', limit: 1 };
  const [first] = await load().listPulls([SHOP], opts);
  const [second] = await load().listPulls([SHOP], { ...opts, cursor: first?.nextCursor });
  assert.deepEqual([numbers(first), first?.nextCursor != null, numbers(second), second?.nextCursor ?? null], [[31], true, [32], null]);
});

test('#230 GitLab\'s 429 (too many requests) is the project\'s error, not an empty list', async () => {
  const { reader } = fakeGlab();
  const [limited] = await load().listPulls([LIMITED], { reader, runs: [], hasCli: () => true, state: 'merged' });
  assert.deepEqual([/429|too many/i.test(String(limited?.error)), limited?.platform, limited?.reason ?? null], [true, 'gitlab', null]);
});

test('#230 without glab installed the GitLab project says no_cli (glab), not an error', async () => {
  const { reader } = fakeGlab();
  const [shop] = await load().listPulls([SHOP], { reader, runs: [], hasCli: (cli) => cli !== 'glab', state: 'open' });
  assert.deepEqual([shop?.reason, shop?.platform, shop?.error ?? null, shop?.pulls], ['no_cli', 'gitlab', null, []]);
});

// the card's CI line (packages/shared/pr-card.js, the PR card the roadmap and the run screen show): an MR with no
// pipeline says CI does not run on MRs, a GitHub PR with no CI still says PRs
test('#230 the card of a GitLab MR with no pipeline says CI does not run on MRs; a GitHub PR\'s says PRs', async () => {
  const PrCard = require('@craftorio/shared/pr-card');
  const mr = byNumber(await listShop({ state: 'open' }), 15);
  const card = { ci: mr.ci, review: { status: 'none', by: [] }, conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: false, blockers: [] } };
  const ciText = (url) => String(PrCard.lines({ ...card, url }).find((l) => l.key === 'ci')?.text ?? '');
  assert.deepEqual([mr.ci?.status, ciText(urlOf(15)), ciText('https://github.com/acme/shop/pull/15')], ['none', 'does not run on MRs', 'does not run on PRs']);
});
