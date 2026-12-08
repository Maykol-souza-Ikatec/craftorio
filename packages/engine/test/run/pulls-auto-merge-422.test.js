// #422 the PRs screen's auto-merge pill, engine side (packages/engine/domains/run/run-pr.js listPulls / pullAutoMerge,
// packages/engine/service/areas/pulls.js): a run's open PR of a project with auto-merge on carries
// `autoMerge` { state, reason? }. The live run waiting in that PR's monitor gives its own state (`liveAutoMerge(runId)`,
// its card's auto_merge: refused with the platform's words, requested, cancelled, or #439 its own setting { enabled });
// without a state, the list's row decides (green → merging only with a live run with auto-merge on, else no_run; a
// live run started without it → off; CI running or a draft → waiting_checks). Off, or a PR no run opened: no autoMerge.
// The CLI is replaced by `reader(cmd, args)` answering fake gh output, as pulls-list-812.test.js does.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/run/run-pr');

const GH_PR = (n, extra = {}) => ({
  number: n, title: `PR ${n}`, url: `https://github.com/acme/shop/pull/${n}`, author: { login: 'eduardo' }, isDraft: false,
  headRefName: `feat-${n}`, baseRefName: 'main', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: 'APPROVED',
  statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS' }], ...extra,
});
const RUNNING = { mergeStateStatus: 'BLOCKED', statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'IN_PROGRESS', conclusion: '' }] };
const SHOP = { id: 'shop', repo: 'https://github.com/acme/shop', autoMerge: { enabled: true, method: 'squash' } };
const runFor = (n) => ({ id: `r${n}`, pr: { url: `https://github.com/acme/shop/pull/${n}` } });

const reader = (prs) => async (cli, args) => (cli === 'gh' && args[0] === 'pr' && args[1] === 'list' ? prs : {});
// the listed PR's autoMerge, as primitives: [state, reason] or null
async function autoMergeOf(prs, { project = SHOP, runs = prs.map((p) => runFor(p.number)), live = () => null, number = prs[0].number } = {}) {
  const [shop] = await load().listPulls([project], { reader: reader(prs), runs, hasCli: () => true, liveAutoMerge: live });
  const all = [...(shop.pulls || []), ...Object.values(shop.groups || {}).flat()];
  const p = all.find((x) => x.number === number);
  return p?.autoMerge ? [p.autoMerge.state, p.autoMerge.reason ?? null] : null;
}

test('#422 PRs screen: a run refused by the platform shows refused with the platform\'s words', async () => {
  const msg = 'Pull request is not mergeable: review required';
  const got = await autoMergeOf([GH_PR(1)], { live: (id) => (id === 'r1' ? { state: 'refused', reason: msg } : null) });
  assert.deepEqual(got, ['refused', msg]);
});

test('#422 PRs screen: a run whose native auto-merge is requested shows requested', async () => {
  const got = await autoMergeOf([GH_PR(2)], { live: () => ({ state: 'requested' }) });
  assert.deepEqual(got, ['requested', null]);
});

test('#422 PRs screen: a run that cancelled its auto-merge on a red check shows cancelled with the reason', async () => {
  const got = await autoMergeOf([GH_PR(3)], { live: () => ({ state: 'cancelled', reason: 'CI failed (lint)' }) });
  assert.deepEqual(got, ['cancelled', 'CI failed (lint)']);
});

// #439: "merging" only when a live run with auto-merge on waits in its monitor; the project setting alone never says it
test('#439 PRs screen: without a live run, a green PR of a run shows no_run, never merging', async () => {
  const got = await autoMergeOf([GH_PR(4)]);
  assert.equal(got?.[0], 'no_run');
});

test('#439 PRs screen: a live run with auto-merge on waiting in its monitor, no state yet, shows merging on a green PR', async () => {
  const got = await autoMergeOf([GH_PR(4)], { live: () => ({ enabled: true }) });
  assert.equal(got?.[0], 'merging');
});

test('#439 PRs screen: a live run started without auto-merge shows off, even with the project setting on', async () => {
  const got = await autoMergeOf([GH_PR(4)], { live: () => ({ enabled: false }) });
  assert.deepEqual(got, ['off', null]);
});

test('#439 PRs screen: the run\'s own state shows even after the project turned auto-merge off', async () => {
  const got = await autoMergeOf([GH_PR(4)], { project: { id: 'shop', repo: 'https://github.com/acme/shop', autoMerge: { enabled: false } }, live: () => ({ state: 'requested' }) });
  assert.deepEqual(got, ['requested', null]);
});

test('#422 PRs screen: without a live run, a PR whose CI runs shows waiting_checks', async () => {
  const got = await autoMergeOf([GH_PR(5, RUNNING)]);
  assert.equal(got?.[0], 'waiting_checks');
});

test('#422 PRs screen: a draft PR never shows merging, even with every check green', async () => {
  const got = await autoMergeOf([GH_PR(6, { isDraft: true })]);
  assert.deepEqual([got !== null, got?.[0] === 'merging'], [true, false]);
});

test('#422 PRs screen: a project with auto-merge off shows no auto-merge state (its run without one either)', async () => {
  const got = await autoMergeOf([GH_PR(7)], { project: { id: 'shop', repo: 'https://github.com/acme/shop', autoMerge: { enabled: false } }, live: () => ({ enabled: false }) });
  assert.equal(got, null);
});

test('#422 PRs screen: a PR no run opened shows no auto-merge state', async () => {
  const got = await autoMergeOf([GH_PR(8)], { runs: [] });
  assert.equal(got, null);
});
