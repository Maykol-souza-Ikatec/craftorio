// #203: security:addReviewFinding (packages/engine/fronts/analyser/channels/security.js): a run's non-blocking
// code review security note filed in the Security tab "from the review", private unless the repository is known
// to be private (#158); a blocking finding is refused (it went back to the developer). Through the service's
// channels, with the platform's visibility as a hook.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService, gitRepo } = require('@craftorio/engine/test/service/helpers');

const REPO = 'https://github.com/acme/demo-app';
const NOTE = { cwe: 'CWE-79', severity: 'medium', confidence: 'high', exploit: 'A display name with a script tag runs in a profile page', file: 'src/views/profile.js', line: 42, fix: 'escape the name' };
const BLOCKER = { cwe: 'CWE-89', severity: 'critical', confidence: 'high', exploit: "GET /orders?id=1' OR '1'='1 returns every order", file: 'src/db/orders.js', line: 30, fix: 'parameterized query' };

async function setup(t, visibility) {
  const { service, api } = makeService(t, { repoVisibility: async () => visibility, fileIssue: async () => ({ number: 1, url: `${REPO}/issues/1` }) });
  service.workspace();
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'demo', folder: dir, repo: REPO });
  const call = (channel, more = {}) => api[channel]({ projectId: p.id, ...more });
  return { call };
}

const fromReview = (view) => view.findings.filter((f) => f.source === 'review');

test('#203 a note of a public repository is filed from the review, private', async (t) => {
  const s = await setup(t, 'public');
  await s.call('security:addReviewFinding', { runId: 'run-203', finding: NOTE });
  const found = fromReview(await s.call('security:findings'));
  assert.equal(found.length, 1);
  assert.equal(found[0].rule, 'CWE-79');
  assert.equal(found[0].file, 'src/views/profile.js');
  assert.equal(found[0].runId, 'run-203');
  assert.equal(found[0].private, true);
});

test('#203 a note of a private repository is not marked private', async (t) => {
  const s = await setup(t, 'private');
  await s.call('security:addReviewFinding', { runId: 'run-203', finding: NOTE });
  const found = fromReview(await s.call('security:findings'));
  assert.equal(found.length, 1);
  assert.equal(found[0].private, false);
});

test('#203 the same note sent twice is one finding', async (t) => {
  const s = await setup(t, 'public');
  await s.call('security:addReviewFinding', { runId: 'run-203', finding: NOTE });
  await s.call('security:addReviewFinding', { runId: 'run-203', finding: NOTE });
  assert.equal(fromReview(await s.call('security:findings')).length, 1);
});

test('#203 a blocking finding is refused and files nothing', async (t) => {
  const s = await setup(t, 'public');
  await assert.rejects(() => s.call('security:addReviewFinding', { runId: 'run-203', finding: BLOCKER }));
  assert.equal(fromReview(await s.call('security:findings')).length, 0);
});
