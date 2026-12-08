// #416 acceptance tests (written before the code): the Oracle's notice of a finished run names the run's
// issue, so the feed can read "L-1 Fix the login button finished" instead of a run id.
// Seams: routineNotice (packages/engine/domains/oracle/oracle-wake.js) fed the workflow.finished event the
// engine emits (its summary carries `issues: [{ number, url, title, local? }]`, engine/workflow.js), and
// createOracle's wake (packages/engine/domains/oracle/oracle.js), which posts the notice to the history the
// renderer draws. Assumed names: the notice and its history message carry `issueKey` ("L-1" for a local
// issue, "#12" for a platform one, RoadmapModel.issueLabel) and `issueTitle`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');

const RUN = '20261208-100000-0a1b2c3d';
const LOCAL = { number: 1, local: true, title: 'Fix the login button' };
const PLATFORM = { number: 12, url: 'https://github.com/o/r/issues/12', title: 'Show the price table' };
const finished = (issues) => ({ type: 'workflow.finished', run_id: RUN, status: 'success', summary: { cost_usd: 0.4, issues } });

test.afterEach(() => I18n.setLanguage('en'));

test('#416 the notice of a finished run with a local issue names its key "L-1" and its title in the text', () => {
  const { routineNotice } = require('../../domains/oracle/oracle-wake');
  const n = routineNotice(finished([LOCAL]), 'finished');
  assert.equal(n.text.includes('L-1'), true, n.text);
  assert.equal(n.text.includes('Fix the login button'), true, n.text);
});

test('#416 the notice of a finished run carries the issue key and title as data', () => {
  const { routineNotice } = require('../../domains/oracle/oracle-wake');
  const n = routineNotice(finished([LOCAL]), 'finished');
  assert.equal(n.issueKey, 'L-1');
  assert.equal(n.issueTitle, 'Fix the login button');
});

test('#416 a platform issue is keyed "#12" with its title', () => {
  const { routineNotice } = require('../../domains/oracle/oracle-wake');
  const n = routineNotice(finished([PLATFORM]), 'finished');
  assert.equal(n.issueKey, '#12');
  assert.equal(n.issueTitle, 'Show the price table');
  assert.equal(n.text.includes('#12'), true, n.text);
});

test('#416 the Oracle\'s history keeps the notice\'s issue key and title for the feed', async (t) => {
  const oracle = require('@craftorio/engine/domains/oracle/oracle');
  const { routineNotice } = require('../../domains/oracle/oracle-wake');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-wake-416-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const o = oracle.createOracle({
    dir: () => dir,
    tools: () => [],
    bridge: { start: async () => { throw new Error('not needed'); } },
    mcpCommand: () => { throw new Error('not needed'); },
    skillsDirs: () => [],
    resolveCommand: () => { throw new Error('not needed'); },
    refuseReal: () => { throw new Error('Simulation only: no real model in tests.'); },
    agent: () => ({ model: 'claude-opus-5-5', effort: 'high' }),
    settings: () => ({ oracle: { dailyBudgetUsd: 1 }, language: { interface: 'en' } }),
  });
  t.after(() => o.release());
  await o.wake({ lines: [], runIds: [RUN], notices: [routineNotice(finished([LOCAL]), 'finished')], mock: true });
  const notices = o.history().filter((m) => m.kind === 'notice');
  assert.equal(notices.length, 1);
  assert.equal(notices[0].issueKey, 'L-1');
  assert.equal(notices[0].issueTitle, 'Fix the login button');
});

test('#416 an issue with no title gives a clean sentence (no double space) and no title', () => {
  const { routineNotice } = require('../../domains/oracle/oracle-wake');
  const n = routineNotice(finished([{ number: 12, url: 'https://github.com/o/r/issues/12' }]), 'finished');
  assert.equal(n.issueKey, '#12');
  assert.equal(n.issueTitle || '', '');
  assert.equal(n.text.includes('#12'), true, n.text);
  assert.equal(/\s{2}/.test(n.text), false, JSON.stringify(n.text));
});

test('#416 pt-BR: the notice of a finished run with an issue names it in Portuguese', () => {
  const { routineNotice } = require('../../domains/oracle/oracle-wake');
  I18n.setLanguage('pt-BR');
  const n = routineNotice(finished([LOCAL]), 'finished');
  assert.equal(n.text.includes('L-1 Fix the login button terminou'), true, n.text);
});

test('#416 guard: a finished run with no issue still gives its notice, with no issue key', () => {
  const { routineNotice } = require('../../domains/oracle/oracle-wake');
  const n = routineNotice({ type: 'workflow.finished', run_id: RUN, status: 'success', summary: { cost_usd: 0.4 } }, 'finished');
  assert.equal(typeof n.text, 'string');
  assert.equal(n.issueKey ?? null, null);
});
