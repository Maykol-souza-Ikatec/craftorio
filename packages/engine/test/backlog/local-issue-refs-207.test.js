// #207 a run's and a refill's issue refs never cross the two kinds. Seams: local-backlog.js markLocalRefs (what
// run:start and backlog:save-doc apply to a ref saved without `local`), backlog.js saveRunToIssue (a local issue has
// no platform issue to save to; preview: no CLI) and live-roadmap.js candidates (a planned L-17 never takes the
// platform's #17 out of the refill).
const test = require('node:test');
const assert = require('node:assert/strict');
const localBacklog = require('../../domains/backlog/local-backlog');
const backlog = require('../../domains/backlog/backlog');
const liveRoadmap = require('../../domains/roadmap/live-roadmap');

const REPO = 'https://github.com/o/r';
const LOCALS = [{ number: 17, url: '', local: true, title: 'Local 17', state: 'open' }];

test('#207 markLocalRefs: a ref with no url and no `local` naming a local issue becomes local', () => {
  const out = localBacklog.markLocalRefs([{ number: 17, url: '', title: 'Local 17' }], LOCALS);
  assert.deepEqual(out.map((r) => [r.number, r.local === true]), [[17, true]]);
});

test('#207 markLocalRefs: a ref with the platform\'s url, or a number no local issue has, stays as it is', () => {
  const refs = [{ number: 17, url: `${REPO}/issues/17` }, { number: 18, url: '' }];
  const out = localBacklog.markLocalRefs(refs, LOCALS);
  assert.deepEqual(out.map((r) => [r.number, r.url, r.local === true]), [[17, `${REPO}/issues/17`, false], [18, '', false]]);
});

test('#207 saveRunToIssue: a legacy run of a local issue ({ number, url: "" }) is refused as a local issue', async () => {
  const run = { status: 'success', mock: false, issues: localBacklog.markLocalRefs([{ number: 17, url: '' }], LOCALS) };
  await assert.rejects(
    backlog.saveRunToIssue({ run, preview: true, platform: 'github', repo: REPO }),
    /L-17 is a local issue/,
  );
});

const issue = (number, over) => ({ number, state: 'open', isEpic: false, labels: [{ name: 'complexity:1' }], pullRequests: [], runs: [], ...over });

test('#207 live-roadmap candidates: a planned local L-17 leaves the platform\'s #17 in the refill', () => {
  const data = {
    issues: [issue(17, { url: `${REPO}/issues/17` })],
    roadmap: { stages: [{ items: [{ status: 'planned', issues: [{ number: 17, local: true }] }] }] },
  };
  assert.deepEqual(liveRoadmap.candidates(data).map((i) => i.number), [17]);
});

test('#207 live-roadmap candidates: a planned platform #17 takes it out of the refill (control)', () => {
  const data = {
    issues: [issue(17, { url: `${REPO}/issues/17` })],
    roadmap: { stages: [{ items: [{ status: 'planned', issues: [{ number: 17, url: `${REPO}/issues/17` }] }] }] },
  };
  assert.deepEqual(liveRoadmap.candidates(data).map((i) => i.number), []);
});
