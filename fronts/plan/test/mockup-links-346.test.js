// #346 linking a mockup to a document, the host side: packages/engine/fronts/plan/domains/mockup-links.js
// (specScreens, requirementIds, listDocuments, cleanLink) and mockups.js setLink / listScreens' `link`.
// listDocuments reads docs.listItems, replaced here by a stub; the spec's file is a real file in a temp repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const docs = require('@craftorio/engine/fronts/plan/domains/docs');
const links = require('@craftorio/engine/fronts/plan/domains/mockup-links');
const mockups = require('@craftorio/engine/fronts/plan/domains/mockups');

const SPEC = [
  '# Orders',
  '',
  '## Requirements',
  '',
  '**R1. List.** List the orders.',
  '',
  '**R2. Filter.** Filter by region (as R9 of the billing spec does).',
  '',
  '**R3. Export.** Export them.',
  '',
  '## Screens and mockups',
  '',
  '### Orders dashboard',
  'Covers R1 and R2.',
  '',
  '### Screen · Export dialog',
  'Covers R3, R3 again.',
  '',
  '## Open questions',
  '### Not a screen',
].join('\n');

const tmp = (t, prefix) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};

test('#346 specScreens reads one screen per ### heading of "Screens and mockups", with its requirement ids', () => {
  assert.deepEqual(links.specScreens(SPEC), [
    { name: 'Orders dashboard', reqs: ['R1', 'R2'] },
    { name: 'Export dialog', reqs: ['R3'] },
  ]);
});

test('#346 specScreens reads the pt-BR section "Telas e mockups" and returns [] without the section', () => {
  assert.deepEqual(links.specScreens('## Telas e mockups\n### Tela: Pedidos\nR4'), [{ name: 'Pedidos', reqs: ['R4'] }]);
  assert.deepEqual(links.specScreens('# Nothing\n### Orphan'), []);
});

test('#346 requirementIds lists the requirements the spec defines (its labels), once, in order, not other mentions', () => {
  assert.deepEqual(links.requirementIds(SPEC), ['R1', 'R2', 'R3']);
  assert.deepEqual(links.requirementIds('---\nitem: R7\n---\nSee R4.'), []);
});

test('#346 listDocuments lists each item\'s intent and spec, a spec with its screens and ids', (t) => {
  const repo = tmp(t, 'links-repo-346-');
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', 'spec.md'), SPEC);
  const original = docs.listItems;
  docs.listItems = () => [{ item: 'orders', title: 'Orders', docs: [
    { doc: 'intent', status: 'accepted', file: 'docs/intent.md' },
    { doc: 'spec', status: 'signed off', file: 'docs/spec.md' },
    { doc: 'plan', status: 'draft', file: 'docs/plan.md' },
  ] }, { item: 'billing', title: 'Billing', docs: [
    { doc: 'spec', status: 'signed-off', file: 'docs/spec.md' },
  ] }, { item: 'draft', title: 'Draft', docs: [
    { doc: 'spec', status: 'draft', file: 'docs/spec.md' },
  ] }];
  t.after(() => { docs.listItems = original; });
  const rows = links.listDocuments(repo, {});
  // a spec past its gate is "signed off" (either spelling, DocModel.isAcceptedStatus); an intent's is "accepted"
  assert.deepEqual(rows.map((r) => [r.item, r.doc, r.kind, r.title, r.accepted, r.screens.length, r.reqs.join(',')]),
    [['orders', 'intent', 'Intent', 'Orders', true, 0, ''], ['orders', 'spec', 'Spec', 'Orders', true, 2, 'R1,R2,R3'],
      ['billing', 'spec', 'Spec', 'Billing', true, 2, 'R1,R2,R3'], ['draft', 'spec', 'Spec', 'Draft', false, 2, 'R1,R2,R3']]);
  assert.equal(links.cleanLink({ item: 'orders', doc: 'spec', screen: 'Orders dashboard' }, rows).review, true);
  assert.equal(links.cleanLink({ item: 'draft', doc: 'spec', screen: 'Orders dashboard' }, rows).review, false);
});

const DOCS = [
  { item: 'orders', doc: 'spec', kind: 'Spec', title: 'Orders', file: 'docs/spec.md', accepted: true },
  { item: 'billing', doc: 'spec', kind: 'Spec', title: 'Billing', file: 'docs/b-spec.md', accepted: false },
  { item: 'billing', doc: 'intent', kind: 'Intent', title: 'Billing', file: 'docs/b-intent.md', accepted: false },
];

test('#346 cleanLink to an accepted spec goes in as a change to review', () => {
  const link = links.cleanLink({ item: 'orders', doc: 'spec', screen: 'Orders dashboard', reqs: ['R1', 'R1', 'bad'], commit: 'abc', version: 2 }, DOCS);
  assert.deepEqual([link.review, link.screen, link.reqs, link.commit, link.version, link.title], [true, 'Orders dashboard', ['R1'], 'abc', 2, 'Orders']);
});

test('#346 cleanLink to a draft spec is no review; an intent keeps no screen', () => {
  const draft = links.cleanLink({ item: 'billing', doc: 'spec', screen: 'Pay', newScreen: true }, DOCS);
  const intent = links.cleanLink({ item: 'billing', doc: 'intent', screen: 'ignored', newScreen: true }, DOCS);
  assert.deepEqual([draft.review, draft.newScreen, intent.review, intent.screen, intent.newScreen], [false, true, false, null, false]);
});

test('#346 cleanLink refuses a spec without a screen and an unknown document', () => {
  assert.throws(() => links.cleanLink({ item: 'orders', doc: 'spec' }, DOCS), /Pick a screen/);
  assert.throws(() => links.cleanLink({ item: 'nope', doc: 'spec', screen: 'x' }, DOCS), /No document/);
});

test('#346 setLink keeps the link in the screen\'s meta.json, listScreens returns it, null unlinks', (t) => {
  const GIT = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];
  const saved = Object.fromEntries(GIT.map((k) => [k, process.env[k]]));
  const cfgDir = tmp(t, 'links-cfg-346-');
  const cfg = path.join(cfgDir, 'config');
  fs.writeFileSync(cfg, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com' });
  t.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const ws = tmp(t, 'links-ws-346-');
  const { slug } = mockups.createScreen(ws, 'p1', { title: 'Orders', html: '<main><h1>Orders</h1></main>' });
  const link = links.cleanLink({ item: 'orders', doc: 'spec', screen: 'Orders dashboard' }, DOCS);
  mockups.setLink(ws, 'p1', slug, link);
  const linked = mockups.listScreens(ws, 'p1').find((s) => s.slug === slug)?.link;
  mockups.setLink(ws, 'p1', slug, null);
  const unlinked = mockups.listScreens(ws, 'p1').find((s) => s.slug === slug)?.link;
  assert.deepEqual([linked?.item, linked?.screen, linked?.review, unlinked], ['orders', 'Orders dashboard', true, null]);
});
