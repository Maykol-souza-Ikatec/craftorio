// #38 acceptance, written before the code: a simulated local issue (packages/engine/domains/backlog/local-backlog.js).
// In simulation a project with no remote gets its first issues in the local backlog, marked simulated, so a new user
// can plan them; they are cleared in one action and never offered for filing on a platform.
// Names the developer provides (the only new ones here):
// - createLocalIssue(dir, projectId, { title, body, labels, simulated: true }): the new issue record carries `simulated: true`
//   (a regular issue never has `simulated: true`);
// - clearSimulatedIssues(dir, projectId): removes every simulated local issue in one call, the regular ones stay.
// Read back through readLocalIssues (the module's own reader), never the storage file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const local = require('../../domains/backlog/local-backlog');

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-simulated-38-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
// a new export (its absence fails the test with its name, not a TypeError at load)
function fn(name) {
  assert.equal(typeof local[name], 'function', `local-backlog.js exports ${name}`);
  return local[name];
}
const listed = (dir) => (local.readLocalIssues(dir, 'p') || []).map((i) => [i.title, i.simulated === true]);

test('#38 a local issue created as simulated is listed with simulated: true; a regular one is not', (t) => {
  const dir = tmpDir(t);
  local.createLocalIssue(dir, 'p', { title: 'Regular issue', body: 'real work' });
  local.createLocalIssue(dir, 'p', { title: 'Simulated issue', body: 'from a simulated run', simulated: true });
  assert.deepEqual(listed(dir), [['Regular issue', false], ['Simulated issue', true]]);
});

test('#38 clearSimulatedIssues removes every simulated issue in one call and keeps the regular ones', (t) => {
  const dir = tmpDir(t);
  local.createLocalIssue(dir, 'p', { title: 'Simulated one', simulated: true });
  local.createLocalIssue(dir, 'p', { title: 'Regular issue' });
  local.createLocalIssue(dir, 'p', { title: 'Simulated two', simulated: true });
  fn('clearSimulatedIssues')(dir, 'p');
  assert.deepEqual(listed(dir), [['Regular issue', false]]);
});

test('#38 once a repository is added, a simulated issue is never offered for filing on the platform', async (t) => {
  const dir = tmpDir(t);
  local.createLocalIssue(dir, 'p', { title: 'Regular issue' });
  local.createLocalIssue(dir, 'p', { title: 'Simulated issue', simulated: true });
  const exec = async () => { throw new Error('a preview runs no CLI'); };
  const out = await local.fileLocalIssues({ dir, projectId: 'p', platform: 'github', repo: 'https://github.com/o/r', preview: true, exec });
  assert.deepEqual(out.issues.map((i) => i.title), ['Regular issue']);
});

// #38 review: a number freed by clearing the simulated issues is never given again (a new issue would inherit the
// removed one's runs and roadmap stage)
test('#38 after the simulated issues are cleared, the next local issue gets a number never used before', (t) => {
  const dir = tmpDir(t);
  local.createLocalIssue(dir, 'p', { title: 'Regular issue' });
  local.createLocalIssue(dir, 'p', { title: 'Simulated one', simulated: true });
  local.createLocalIssue(dir, 'p', { title: 'Simulated two', simulated: true });
  fn('clearSimulatedIssues')(dir, 'p');
  const next = local.createLocalIssue(dir, 'p', { title: 'Next issue' });
  assert.equal(next.number, 4);
});

test('#38 a local issues file written before #38 (no last number) keeps numbering from its highest issue', (t) => {
  const dir = tmpDir(t);
  const issue = (number, title) => ({ number, title, body: '', labels: [], state: 'open', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' });
  fs.writeFileSync(path.join(dir, 'p.local-issues.json'), JSON.stringify({ projectId: 'p', issues: [issue(2, 'Two'), issue(7, 'Seven')] }));
  const next = local.createLocalIssue(dir, 'p', { title: 'Next issue' });
  assert.equal(next.number, 8);
  assert.deepEqual(local.readLocalIssues(dir, 'p').map((i) => [i.number, i.title]), [[2, 'Two'], [7, 'Seven'], [8, 'Next issue']]);
});
