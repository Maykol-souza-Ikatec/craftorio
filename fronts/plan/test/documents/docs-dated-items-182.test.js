// #182 dated work items in the Documents service (packages/engine/fronts/plan/domains/docs.js): a work
// item's folder, its id, is `YYYY-MM-DD-<name>` with its creation day (docs/work/CONVENTIONS.md), and
// `item:` in its documents' front matter equals it. Acceptance tests written before the code, through
// the service's public functions on a throwaway git repository:
// - createDoc(dir, { item: '<name>', doc, title, date? }) → { item: '<date>-<name>', … }: a new item gets
//   the creation day (the `date` given, else today in the machine's local time zone) in front of its
//   name; an id that is already dated is kept as it is (no second date);
// - recordIncident's new intent item (#650) is dated with the incident's day;
// - listItems(dir): each entry keeps `item` (the dated id) and ALSO exposes, for the screens, the name
//   without the date and the date. The field names are the developer's choice: the tests look for any
//   field (other than `item`) whose value is 'modular-monolith', and any whose value is '2026-11-29'
//   (`name` and `date` suggested);
// - readDoc(dir, { item: '<old undated name>', doc }): an old id is accepted and resolves to the dated
//   item, whose new id comes back in `item` and whose files are the dated folder's (the pointer to the
//   new id).
// The modules are required inside each test so the file loads whatever their shape.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeRepo } = require('@craftorio/engine/test/repo-workflow-fixtures-485');

const load = () => require('@craftorio/engine/fronts/plan/domains/docs');

const DATED_ID = '2026-11-29-modular-monolith';
const fm = (fields) => `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
const intent = (item, date) => `${fm({ item, stage: 'intent', status: 'accepted', date, translation: 'intent.pt-BR.md' })}
# Intent: Modular monolith

## Problem

The suite is slow.
`;
const intentPt = (item, date) => `${fm({ item, stage: 'intent', status: 'accepted', date, source: 'intent.md' })}
# Intenção: Monólito modular

## Problema

A suíte é lenta.
`;
const FILES = {
  [`docs/work/${DATED_ID}/intent.md`]: intent(DATED_ID, '2026-11-29'),
  [`docs/work/${DATED_ID}/intent.pt-BR.md`]: intentPt(DATED_ID, '2026-11-29'),
  'docs/work/2026-10-31-write-doc/intent.md': intent('2026-10-31-write-doc', '2026-10-31').replace('Modular monolith', 'Write doc'),
};

function repo(t, files = FILES) {
  const r = makeRepo(t, files);
  r.git('config', 'user.name', 'Test');
  r.git('config', 'user.email', 'test@example.com');
  r.git('config', 'core.autocrlf', 'false');
  return r;
}
const read = (r, rel) => fs.readFileSync(path.join(r.dir, ...rel.split('/')), 'utf8');
const exists = (r, rel) => fs.existsSync(path.join(r.dir, ...rel.split('/')));
const itemOf = (text) => (/^item:\s*(\S+)/m.exec(text) || [])[1] || null;
// today's calendar day where the machine is, YYYY-MM-DD (a literal formatter, not the service's)
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// the fields of a listed entry (other than its id) whose value is `value`
const fieldsWith = (entry, value) => Object.entries(entry || {}).filter(([k, v]) => k !== 'item' && v === value).map(([k]) => k);

// ---- new items are dated ------------------------------------------------------------------------

test('#182 createDoc of a new item names its folder <date>-<name> and its front matter item: the same', (t) => {
  const r = repo(t);
  const res = load().createDoc(r.dir, { item: 'offline-mode', doc: 'intent', title: 'Offline mode', date: '2026-12-02' });
  assert.equal(res.item, '2026-12-02-offline-mode');
  assert.equal(exists(r, 'docs/work/2026-12-02-offline-mode/intent.md'), true, 'no dated intent.md');
  assert.equal(exists(r, 'docs/work/offline-mode'), false, 'an undated folder was created');
  assert.equal(itemOf(read(r, 'docs/work/2026-12-02-offline-mode/intent.md')), '2026-12-02-offline-mode');
  assert.equal(itemOf(read(r, 'docs/work/2026-12-02-offline-mode/intent.pt-BR.md')), '2026-12-02-offline-mode');
});

test('#182 createDoc without a date dates the new item with today (local time)', (t) => {
  const r = repo(t);
  const before = localDay();
  const res = load().createDoc(r.dir, { item: 'offline-mode', doc: 'intent', title: 'Offline mode' });
  const after = localDay();
  const expected = [`${before}-offline-mode`, `${after}-offline-mode`];
  assert.equal(expected.includes(res.item), true, `item ${res.item}, expected ${expected[0]}`);
  assert.equal(exists(r, `docs/work/${res.item}/intent.md`), true);
  assert.equal(itemOf(read(r, `docs/work/${res.item}/intent.md`)), res.item);
});

test('#182 createDoc of a document of an existing dated item keeps its id (no second date)', (t) => {
  const r = repo(t);
  const res = load().createDoc(r.dir, { item: DATED_ID, doc: 'spec', title: 'Modular monolith', date: '2026-12-02' });
  assert.equal(res.item, DATED_ID);
  assert.equal(exists(r, `docs/work/${DATED_ID}/spec.md`), true);
  assert.equal(itemOf(read(r, `docs/work/${DATED_ID}/spec.md`)), DATED_ID);
});

test('#182 an incident\'s new intent item is dated with the incident\'s day', (t) => {
  const r = repo(t);
  const res = load().recordIncident(r.dir, { item: DATED_ID, date: '2026-12-02', source: 'monitor', error: 'Export crashed on empty runs' });
  const fresh = res?.intent?.item || '';
  assert.match(fresh, /^2026-12-02-[a-z0-9][a-z0-9-]*$/);
  assert.equal(res.intent.file, `docs/work/${fresh}/intent.md`);
  assert.equal(itemOf(read(r, `docs/work/${fresh}/intent.md`)), fresh);
});

// ---- read by the dated id; the name and the date for the screens -------------------------------------

test('#182 listItems lists a dated item by its dated id', (t) => {
  const r = repo(t);
  const ids = load().listItems(r.dir).map((it) => it.item);
  assert.deepEqual(ids.filter((id) => id === DATED_ID), [DATED_ID]);
});

test('#182 a listed item exposes its name without the date', (t) => {
  const r = repo(t);
  const entry = load().listItems(r.dir).find((it) => it.item === DATED_ID);
  assert.notDeepEqual(fieldsWith(entry, 'modular-monolith'), [], `no field holds the name: ${JSON.stringify(entry)}`);
});

test('#182 a listed item exposes its creation date (the folder\'s)', (t) => {
  const r = repo(t);
  const entry = load().listItems(r.dir).find((it) => it.item === DATED_ID);
  assert.notDeepEqual(fieldsWith(entry, '2026-11-29'), [], `no field holds the date: ${JSON.stringify(entry)}`);
});

test('#182 readDoc reads a dated item by its dated id', (t) => {
  const r = repo(t);
  const doc = load().readDoc(r.dir, { item: DATED_ID, doc: 'intent' });
  assert.equal(doc.item, DATED_ID);
  assert.equal(doc.source.file, `docs/work/${DATED_ID}/intent.md`);
});

// ---- old links: the old id is accepted and points to the new one -------------------------------------

test('#182 readDoc accepts an old undated id and answers with the dated item', (t) => {
  const r = repo(t);
  const doc = load().readDoc(r.dir, { item: 'modular-monolith', doc: 'intent' });
  assert.equal(doc.item, DATED_ID);
  assert.equal(doc.source.file, `docs/work/${DATED_ID}/intent.md`);
  assert.equal(doc.source.markdown.includes('# Intent: Modular monolith'), true);
  assert.equal(doc.translation?.file, `docs/work/${DATED_ID}/intent.pt-BR.md`);
});

test('#182 an old id with no dated item behind it is still unknown', (t) => {
  const r = repo(t);
  assert.throws(() => load().readDoc(r.dir, { item: 'never-existed', doc: 'intent' }));
});
