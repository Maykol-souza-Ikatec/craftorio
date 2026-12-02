// #182 internals: the folder a work item id reads (engine/work-item.js), the folder a new document of a
// name goes to (DocModel.itemFor), the reader's copy (site/assets/order.js datedId), an old id in
// recordDocs, and the editor's commit subjects (listChanges / undoChange strip `docs(<item>): `).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const DocModel = require('@craftorio/shared/doc-model');
const { newWorkItem, workItemFolder, workItemNames } = require('../engine/work-item');
const { recordDocs } = require('../engine/record-docs-step');
const docs = require('../fronts/plan/domains/docs');
const { datedId } = require('../../../site/assets/order');

function project(t, folders) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-item-182-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const f of folders) fs.mkdirSync(path.join(dir, 'docs', 'work', f), { recursive: true });
  return dir;
}

test('itemFor: an existing folder of the same name is reused, else the name dated with the day', () => {
  const names = ['2026-11-29-issue-42-export', 'onboarding', 'README.md'];
  assert.equal(DocModel.itemFor(names, '2026-12-03-issue-42-export', '2026-12-03'), '2026-11-29-issue-42-export');
  assert.equal(DocModel.itemFor(names, 'issue-42-export', '2026-12-03'), '2026-11-29-issue-42-export');
  assert.equal(DocModel.itemFor(names, 'onboarding', '2026-12-03'), 'onboarding');
  assert.equal(DocModel.itemFor(names, 'new-thing', '2026-12-03'), '2026-12-03-new-thing');
  assert.equal(DocModel.itemFor([], '2026-12-03-new-thing', '2026-12-04'), '2026-12-03-new-thing');
});

test('workItemFolder / newWorkItem read the project\'s docs/work folders', (t) => {
  const dir = project(t, ['2026-10-20-modular-monolith', '2026-11-01-write-doc']);
  assert.deepEqual(workItemNames(dir).sort(), ['2026-10-20-modular-monolith', '2026-11-01-write-doc']);
  assert.equal(workItemFolder(dir, 'modular-monolith'), '2026-10-20-modular-monolith');
  assert.equal(workItemFolder(dir, '2026-11-01-write-doc'), '2026-11-01-write-doc');
  assert.equal(workItemFolder(dir, 'unknown'), 'unknown');
  assert.equal(newWorkItem(dir, 'write-doc', '2026-12-02'), '2026-11-01-write-doc');
  assert.equal(newWorkItem(dir, 'fresh', '2026-12-02'), '2026-12-02-fresh');
  assert.deepEqual(workItemNames(path.join(dir, 'none')), []);
  assert.equal(workItemFolder(null, 'x'), 'x');
});

test('the reader\'s datedId: an old link opens the newest dated folder of its name', () => {
  const names = ['2026-10-20-write-doc', '2026-11-01-write-doc', 'plain'];
  assert.equal(datedId(names, 'write-doc'), '2026-11-01-write-doc');
  assert.equal(datedId(names, 'plain'), null);
  assert.equal(datedId(names, '2026-10-20-write-doc'), null);
  assert.equal(datedId(names, 'missing'), null);
});

function gitRepo(dir) {
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  return git;
}

test('recordDocs with an old undated id records in the dated folder', async (t) => {
  const dir = project(t, []);
  const git = gitRepo(dir);
  const item = '2026-10-20-modular-monolith';
  docs.createDoc(dir, { item, doc: 'plan', title: 'Modular monolith', date: '2026-10-20' });
  git('add', '-A');
  const out = await recordDocs(dir, { item: 'modular-monolith', run: 'run-1', merged_commit: 'abcdef1234', evidence: {}, date: '2026-12-02' }).catch((e) => ({ error: e.message }));
  assert.equal(out.error, undefined, out.error);
  assert.equal(out.item, item);
});

test('a request\'s commit subject keeps the space after docs(<item>): listChanges shows the request, undo says undo', (t) => {
  const dir = project(t, []);
  const git = gitRepo(dir);
  const created = docs.createDoc(dir, { item: 'shorten', doc: 'intent', title: 'Shorten', date: '2026-12-02' });
  assert.equal(created.item, '2026-12-02-shorten');
  const md = fs.readFileSync(path.join(dir, 'docs', 'work', created.item, 'intent.md'), 'utf8');
  const line = md.split('\n').findIndex((l) => l.startsWith('# ')) + 1;
  docs.applyRequest(dir, { item: created.item, doc: 'intent', messageId: 'req-1', request: 'Shorten the summary', source: { lines: { start: line, end: line }, text: '# Intent: Short' } });
  const [change] = docs.listChanges(dir, { item: 'shorten' });
  assert.equal(change.subject, 'Shorten the summary');
  docs.undoChange(dir, { commit: change.commit });
  assert.match(git('log', '-1', '--format=%s').toString(), /^docs\(2026-12-02-shorten\): undo Shorten the summary/);
});

test('createDoc with exact and an old id writes item: the dated folder', (t) => {
  const dir = project(t, ['2026-10-20-old']);
  gitRepo(dir);
  const out = docs.createDoc(dir, { item: 'old', doc: 'intent', title: 'Old', exact: true });
  assert.equal(out.item, '2026-10-20-old');
  const fm = DocModel.frontMatter(fs.readFileSync(path.join(dir, 'docs', 'work', '2026-10-20-old', 'intent.md'), 'utf8'));
  assert.equal(fm.item, '2026-10-20-old');
});
