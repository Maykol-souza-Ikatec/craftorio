// #225 the channel pulls:list (channels/pulls.js, service/areas/pulls.js) takes a state, filters and a cursor, and
// answers pulls:list's schema (packages/engine/service/channels/pulls.js: counts per state, the PRs with their fields).
// Acceptance tests, written before the code. Seams: the service on a scratch workspace (./helpers makeService) with
// one project on github.com/acme/shop and the platform's CLI through the host's readPrJson, the fake gh of
// ../run/pulls-gh-fake-225.js. Under the test runner every service call is also checked against schema.result.
// The interface these tests assume (the names where the contract is silent):
//   pulls:list params { projectId, state: open | merged | closed, filters: { author: people | bots, fromRun: boolean,
//     ci: passed | failed | running | none, review: approved | changes_requested | required | none, search: text },
//     cursor: string | null } → { projects: [{ projectId, name, platform, repo, error, reason, counts: { open,
//     merged, closed }, pulls: [Pull], groups, nextCursor }] }; a state or filter value outside these is refused (400).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const { REPO, fakeGh } = require('../run/pulls-gh-fake-225');

const channelEntry = () => require('../../service/channels/pulls')({}).find((c) => c.channel === 'pulls:list');
const validate = (value, schema) => require('../../domains/workspace/json-schema').validateSchema(value, schema, 'pulls:list');

async function setup(t) {
  const { reader } = fakeGh();
  const { service, api } = makeService(t, { readPrJson: (cli, args) => reader(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'service-pulls-225-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  return { api, projectId: p.id };
}
const numbers = (answer) => (answer?.projects?.[0]?.pulls || []).map((p) => p.number).sort((a, b) => a - b);

test('#225 pulls:list with state merged answers the merged PRs and the counts per state, within its schema', async (t) => {
  const { api, projectId } = await setup(t);
  const answer = await api['pulls:list']({ projectId, state: 'merged' });
  assert.deepEqual([numbers(answer), answer?.projects?.[0]?.counts], [[21, 22, 23], { open: 5, merged: 3, closed: 2 }]);
});

test('#225 pulls:list hands its filters to the list: author bots answers the bots\' open PRs', async (t) => {
  const { api, projectId } = await setup(t);
  const answer = await api['pulls:list']({ projectId, state: 'open', filters: { author: 'bots' } });
  assert.deepEqual(numbers(answer), [14]);
});

test('#225 pulls:list params: a state, every filter and a cursor are accepted', () => {
  const entry = channelEntry();
  const arg = { projectId: 'shop', state: 'closed', filters: { author: 'people', fromRun: false, ci: 'failed', review: 'approved', search: 'electron' }, cursor: 'page-2' };
  assert.deepEqual([entry?.params?.includes('state'), entry?.params?.includes('filters'), entry?.params?.includes('cursor'), validate(arg, entry?.schema?.params)], [true, true, true, []]);
});

test('#225 pulls:list refuses a state or a filter value outside the contract, as a client error naming it', async (t) => {
  const { api, projectId } = await setup(t);
  const badState = await api['pulls:list']({ projectId, state: 'draft' }).then(() => null, (e) => e);
  const badCi = await api['pulls:list']({ projectId, state: 'open', filters: { ci: 'green' } }).then(() => null, (e) => e);
  assert.deepEqual(
    [badState?.status, /state/.test(String(badState?.message)), badCi?.status, /ci/.test(String(badCi?.message))],
    [400, true, 400, true],
  );
});

test('#225 pulls:list result schema: a project answers its counts per state and its PRs', () => {
  const schema = channelEntry()?.schema?.result;
  const pull = {
    number: 21, title: 'PR 21', url: `${REPO}/pull/21`, author: 'ana', bot: false, draft: false, state: 'merged', head: 'feat-21', base: 'main',
    createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-30T10:00:00Z', mergedAt: '2026-11-30T10:00:00Z', mergedBy: 'ana',
    commits: 1, changedFiles: 1, additions: 1, deletions: 0, ci: { status: 'passed', passed: 2, total: 2, failed: [] },
    review: { status: 'approved', by: ['ana'] }, conflicts: { status: 'none' }, runId: null, stack: null, group: 'others', next: { key: 'merged' },
  };
  const project = { projectId: 'shop', name: 'Shop', platform: 'github', repo: REPO, error: null, reason: null, counts: { open: 5, merged: 3, closed: 2 }, pulls: [pull], groups: { needYou: [], waiting: [], others: [] }, nextCursor: null };
  const noCounts = { ...project };
  delete noCounts.counts;
  assert.deepEqual([validate({ projects: [project] }, schema), validate({ projects: [noCounts] }, schema).length > 0], [[], true]);
});
