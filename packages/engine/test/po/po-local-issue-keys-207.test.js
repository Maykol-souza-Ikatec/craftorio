// #207 the Product Owner by issue key: a local issue ("L-<n>") and the platform's issue with the same number are
// never confused. Seams: product-owner.js normalizeAnswer (selection, groups, enrich, splits), runHistory +
// backlogReport (the attached issues, "Finished runs"), po-reorganize.js turnPlanned and po-labels.js labelEstimates
// (a local issue's estimate labels the local issue, never the platform's; no real CLI: an injected exec).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const productOwner = require('../../domains/po/product-owner');
const poReorganize = require('../../domains/po/po-reorganize');
const poLabels = require('../../domains/po/po-labels');
const localBacklog = require('../../domains/backlog/local-backlog');

const REPO = 'https://github.com/o/r';
const WORKFLOWS = [{ file: 'feature.yaml', name: 'feature', inputs: { task: {} } }];
const BODY = ['## Problem', 'Something is wrong on the report screen.', '', '## Tasks', '- [ ] Fix the first part', '- [ ] Fix the second part'].join('\n');
const local = (number, extra) => ({ number, url: '', local: true, state: 'open', title: `Local ${number}`, labels: [], body: BODY, ...extra });
const platform = (number, extra) => ({ number, url: `${REPO}/issues/${number}`, state: 'open', title: `Platform ${number}`, labels: [], body: BODY, ...extra });
const ISSUES = [local(17), platform(17), platform(3)];
const normalize = (answer, opts = {}) => productOwner.normalizeAnswer({ summary: 'ok', groups: [], conflicts: [], enrich: [], ...answer }, { issues: ISSUES, history: [], workflows: WORKFLOWS, ...opts });

const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-keys-207-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('#207 normalizeAnswer: a group naming "L-17" and 17 keeps both, each as its own key', () => {
  const answer = normalize({ groups: [{ name: 'Both', issues: ['L-17', 17], workflow: 'feature.yaml', reason: 'Same files.' }] });
  const keys = answer.groups.flatMap((g) => g.issues).map(String).sort();
  assert.deepEqual(keys, ['17', 'L-17']);
});

test('#207 normalizeAnswer: enrich keeps "L-17" as the local issue and 17 as the platform one', () => {
  const answer = normalize({ enrich: [{ issue: 'L-17', reason: 'vague' }, { issue: 17, reason: 'vague too' }] });
  assert.deepEqual(answer.enrich.map((e) => e.issue), ['L-17', 17]);
});

test('#207 normalizeAnswer: a closed attached "L-17" is listed closed as "L-17", the open platform #17 is not', () => {
  const issues = [local(17, { state: 'closed' }), platform(17)];
  const answer = normalize({}, { issues, selection: ['L-17', 17] });
  assert.deepEqual(answer.closed || [], ['L-17']);
});

test('#207 normalizeAnswer: a split naming a local issue is dropped; 17 with a collision is the platform issue\'s', () => {
  const big = { labels: [{ name: 'complexity:4' }] };
  const issues = [local(17, big), platform(17, big)];
  const children = [{ title: 'Part one', tasks: [1] }, { title: 'Part two', tasks: [2] }];
  const answer = normalize({ splits: [{ issue: 'L-17', children }, { issue: 17, children }] }, { issues });
  assert.deepEqual(answer.splits.map((s) => [s.issue, s.title]), [[17, 'Platform 17']]);
});

test('#207 normalizeAnswer: in a project with no repository, a bare number naming its local issue is never split', () => {
  const issues = [local(5, { labels: [{ name: 'complexity:4' }] })];
  const children = [{ title: 'Part one', tasks: [1] }, { title: 'Part two', tasks: [2] }];
  const answer = normalize({ splits: [{ issue: 5, children }] }, { issues });
  assert.deepEqual(answer.splits, []);
});

test('#207 backlogReport: "Finished runs" shows L-17 for the local issue\'s run and #17 for the platform\'s', () => {
  const run = (runId, ref) => ({ runId, workflow: 'feature', status: 'success', finishedAt: '2026-12-01T10:00:00Z', mock: false, issues: [ref], durationMs: 60000, gateWaitMs: 0, costUsd: 1, tokens: { total: 1000 } });
  const history = productOwner.runHistory([run('r-local', { number: 17, local: true }), run('r-platform', { number: 17, url: `${REPO}/issues/17` })], ISSUES);
  const report = productOwner.backlogReport({ data: { projectId: 'p', issues: ISSUES }, workflows: WORKFLOWS, history });
  const lines = report.split('\n').filter((l) => /^- r-(local|platform) /.test(l));
  assert.deepEqual(lines.map((l) => [l.split(' ')[1], /issues (\S+?) ·/.exec(l)?.[1]]), [['r-local', 'L-17'], ['r-platform', '#17']]);
});

test('#207 backlogReport: attaching "L-17" attaches the local issue only, shown "L-17"', () => {
  const report = productOwner.backlogReport({ data: { projectId: 'p', issues: ISSUES }, workflows: WORKFLOWS, selection: ['L-17'] });
  const attached = report.split('## Attached issues')[1]?.split('## Other open issues')[0] || '';
  assert.deepEqual([/### L-17 Local 17/.test(attached), /### #17 /.test(attached)], [true, false]);
});

test('#207 backlogReport: attaching 17 with a collision attaches the platform issue, shown "#17"', () => {
  const report = productOwner.backlogReport({ data: { projectId: 'p', issues: ISSUES }, workflows: WORKFLOWS, selection: [17] });
  const attached = report.split('## Attached issues')[1]?.split('## Other open issues')[0] || '';
  assert.deepEqual([/### #17 Platform 17/.test(attached), /### L-17 /.test(attached)], [true, false]);
});

test('#207 po-reorganize turnPlanned: a planned L-17 does not make the platform #17 count as planned', () => {
  const data = {
    issues: ISSUES,
    roadmap: { stages: [{ name: '', items: [{ id: 'a', status: 'planned', workflow: 'feature.yaml', issues: [{ number: 17, local: true, title: 'Local 17' }] }] }] },
  };
  assert.deepEqual([poReorganize.turnPlanned(data, ['L-17']), poReorganize.turnPlanned(data, [17])], [true, false]);
});

test('#207 po-reorganize normalize: a group naming "L-17" moves the planned local item, never the platform\'s #17', () => {
  const data = {
    issues: ISSUES,
    roadmap: { stages: [{ name: '', items: [
      { id: 'a', status: 'planned', workflow: 'feature.yaml', issues: [{ number: 17, local: true, title: 'Local 17' }] },
      { id: 'b', status: 'planned', workflow: 'feature.yaml', issues: [{ number: 17, url: `${REPO}/issues/17`, title: 'Platform 17' }] },
    ] }] },
  };
  const out = poReorganize.normalize({ summary: 's', groups: [{ name: 'Local', issues: ['L-17'], workflow: 'feature.yaml', stage: 1, reason: 'r' }] }, { data, workflows: WORKFLOWS });
  assert.deepEqual([out.groups.map((g) => [g.issues, g.sources]), out.left], [[[['L-17'], ['a']]], [17]]);
});

const labelsOf = (dir, projectId, number) => ((localBacklog.readLocalIssues(dir, projectId) || []).find((i) => i.number === number)?.labels || [])
  .map((l) => String(l?.name ?? l)).filter((l) => /^complexity/.test(l));

test('#207 labelEstimates: the estimate of "L-n" labels the local issue and never calls the platform for #n', async (t) => {
  const dir = tmp(t);
  const a = localBacklog.createLocalIssue(dir, 'p', { title: 'Local one', body: 'x' });
  const calls = [];
  const exec = async (cli, args) => { calls.push([cli, ...args]); return ''; };
  const key = `L-${a.number}`;
  const stages = [{ items: [{ issues: [key], estimated: [{ issue: key, complexity: 2 }] }] }];
  await poLabels.labelEstimates({ dir, projectId: 'p', stages, issues: [platform(a.number)], platform: 'github', repo: REPO, exec });
  assert.deepEqual([labelsOf(dir, 'p', a.number), calls.length], [['complexity:2'], 0]);
});

test('#207 labelEstimates: the estimate of the platform\'s #n labels it through exec and leaves the local L-n alone', async (t) => {
  const dir = tmp(t);
  const a = localBacklog.createLocalIssue(dir, 'p', { title: 'Local one', body: 'x' });
  const calls = [];
  const exec = async (cli, args) => { calls.push([cli, ...args].join(' ')); return args[1] === 'list' ? '[]' : ''; };
  const stages = [{ items: [{ issues: [a.number], estimated: [{ issue: a.number, complexity: 3 }] }] }];
  const done = await poLabels.labelEstimates({ dir, projectId: 'p', stages, issues: [platform(a.number)], platform: 'github', repo: REPO, exec });
  const edited = calls.filter((c) => c.includes('complexity:3') && c.includes(String(a.number)) && !/label create/.test(c));
  assert.deepEqual([done, edited.length > 0, labelsOf(dir, 'p', a.number)], [[a.number], true, []]);
});
