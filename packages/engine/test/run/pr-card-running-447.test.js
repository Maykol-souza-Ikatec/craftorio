// #447: a failed check while others still run is not the whole story: the PR monitor's card (packages/shared/pr-card.js)
// and the PRs screen's entry (run-pr.js pullNext, the Preview's next.* words) say how many checks still run.
// Seams: github.pullCi on a `gh pr view` JSON, PrCard.lines, runPr.pullNext; the English catalog (i18n t).
const test = require('node:test');
const assert = require('node:assert/strict');
const github = require('../../../shared/platforms/github');
const PrCard = require('../../../shared/pr-card');
const runPr = require('../../domains/run/run-pr');

const check = (name, status, conclusion = null) => ({ __typename: 'CheckRun', name, status, conclusion });
const rollup = [check('quick', 'COMPLETED', 'FAILURE'), check('slow', 'IN_PROGRESS'), check('lint', 'COMPLETED', 'SUCCESS')];

test('#447 github.pullCi lists the checks still running next to the failed ones', () => {
  const ci = github.pullCi({ statusCheckRollup: rollup });
  assert.equal(ci.status, 'failed');
  assert.deepEqual(ci.failed, ['quick']);
  assert.deepEqual(ci.running, ['slow']);
});

test('#447 the PR card\'s CI line says a check still runs; without one it reads as before', () => {
  const ciText = (ci) => PrCard.lines({ ci, result: { ready: false, blockers: [] } }).find((l) => l.key === 'ci');
  const line = ciText({ status: 'failed', failed: ['quick'], running: ['slow'] });
  assert.equal(line.text, 'failed (quick) · 1 running');
  assert.equal(line.tone, 'bad');
  assert.equal(ciText({ status: 'failed', failed: ['quick'], running: [] }).text, 'failed (quick)');
  assert.equal(ciText({ status: 'failed', failed: ['quick'] }).text, 'failed (quick)', 'a GitLab card (no running list) is unchanged');
});

test('#447 the PRs screen\'s entry says the failed check and how many still run', () => {
  const pull = { state: 'failing', ci: { status: 'failed', failed: ['quick'], running: ['slow'], passed: 1, total: 3 }, review: { status: 'none', by: [] }, conflicts: { status: 'none' } };
  assert.deepEqual(runPr.pullNext(pull), { key: 'check_failed_running', check: 'quick', count: 1 });
  const done = { ...pull, ci: { ...pull.ci, running: [] } };
  assert.deepEqual(runPr.pullNext(done), { key: 'check_failed', check: 'quick' });
});
