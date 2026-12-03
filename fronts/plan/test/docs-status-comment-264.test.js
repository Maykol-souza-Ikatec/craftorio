// #264 a document's status with an inline comment in its front matter
// (`status: proposed # the owner's decisions ...`): the Documents service
// (packages/engine/fronts/plan/domains/docs.js) answers the status without the comment, like listItems
// already does. Acceptance tests written before the code, through the service's public functions on a
// throwaway git repository:
// - readDoc(dir, { item, doc }).status is 'proposed', and reading leaves the file as it was;
// - listIntents(dir) gives the intent's status 'proposed' too;
// - the same with the documents under intents/ (#259: listIntents/readDoc's `folder` option).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeRepo } = require('@craftorio/engine/test/repo-workflow-fixtures-485');

const load = () => require('@craftorio/engine/fronts/plan/domains/docs');

const ITEM = '2026-12-01-offline-mode';
const doc = (stage) => `---
item: ${ITEM}
stage: ${stage}
status: proposed # the owner's decisions are pending
date: 2026-12-01
---

# ${stage === 'intent' ? 'Intent' : 'Spec'}: Offline mode

## Problem

The app needs a network.
`;

function repo(t, base = 'docs/work') {
  const r = makeRepo(t, {
    [`${base}/${ITEM}/intent.md`]: doc('intent'),
    [`${base}/${ITEM}/spec.md`]: doc('spec'),
  });
  r.git('config', 'user.name', 'Test');
  r.git('config', 'user.email', 'test@example.com');
  r.git('config', 'core.autocrlf', 'false');
  return r;
}
const read = (r, rel) => fs.readFileSync(path.join(r.dir, ...rel.split('/')), 'utf8');

test('#264 readDoc answers a status without its inline comment', (t) => {
  const r = repo(t);
  const res = load().readDoc(r.dir, { item: ITEM, doc: 'spec' });
  assert.equal(res.status, 'proposed');
});

test('#264 readDoc of an intent answers a status without its inline comment', (t) => {
  const r = repo(t);
  const res = load().readDoc(r.dir, { item: ITEM, doc: 'intent' });
  assert.equal(res.status, 'proposed');
});

test('#264 reading a document leaves its front matter comment in the file', (t) => {
  const r = repo(t);
  const before = read(r, `docs/work/${ITEM}/spec.md`);
  load().readDoc(r.dir, { item: ITEM, doc: 'spec' });
  const after = read(r, `docs/work/${ITEM}/spec.md`);
  assert.equal(after === before, true, 'the file changed on reading');
  assert.equal(after.includes("status: proposed # the owner's decisions are pending"), true);
});

test('#264 listIntents answers a status without its inline comment', (t) => {
  const r = repo(t);
  const entry = load().listIntents(r.dir).find((it) => it.item === ITEM);
  assert.equal(entry?.status, 'proposed');
});

test('#264 with the documents under intents/, readDoc and listIntents drop the comment too', (t) => {
  const r = repo(t, 'intents');
  const d = load();
  const res = d.readDoc(r.dir, { item: ITEM, doc: 'spec', folder: 'intents' });
  const entry = d.listIntents(r.dir, { folder: 'intents' }).find((it) => it.item === ITEM);
  assert.deepEqual([res.source.file, res.status, entry?.status], [`intents/${ITEM}/spec.md`, 'proposed', 'proposed']);
});

test('#264 listItems answers the same status without the comment (as it already does)', (t) => {
  const r = repo(t);
  const entry = load().listItems(r.dir).find((it) => it.item === ITEM);
  assert.equal(entry?.docs.find((x) => x.doc === 'spec')?.status, 'proposed');
});

// the editor's stepper shows the Maintain step's status from listItems' item.maintain
test('#264 listItems answers the maintain document\'s status without its inline comment', (t) => {
  const r = makeRepo(t, {
    [`docs/work/${ITEM}/intent.md`]: doc('intent'),
    [`docs/work/${ITEM}/maintain.md`]: `---\nitem: ${ITEM}\nstage: maintain\nstatus: watching # two incidents last week\n---\n\n# Maintain: Offline mode\n`,
  });
  const entry = load().listItems(r.dir).find((it) => it.item === ITEM);
  assert.deepEqual([entry?.maintain?.file, entry?.maintain?.status], [`docs/work/${ITEM}/maintain.md`, 'watching']);
});
