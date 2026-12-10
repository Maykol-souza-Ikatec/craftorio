// #569 a change of the pt-BR text alone is an item of its section (translationOnly, fronts/plan/views/docs/docs-changes.js
// items), but a translation behind the source never makes one: when a request adds a section to the source and the
// pt-BR does not get it yet, the sections after it are not counted as changed in pt-BR (the pt-BR sections pair with
// the source's by index only while the two have as many).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const DocsChanges = require(path.join(__dirname, '..', '..', 'views', 'docs', 'docs-changes.js'));

const EN_BEFORE = ['# Spec: demo', '', '## Requirements', '', 'The screen lists the items.', '', '## Design', '', 'A table.', '', '## Open questions', '', 'None.', ''].join('\n');
const EN_AFTER = ['# Spec: demo', '', '## Requirements', '', 'The screen lists the items.', '', '## Scope', '', 'Only the list.', '', '## Design', '', 'A table.', '', '## Open questions', '', 'None.', ''].join('\n');
const PT = ['# Spec: demo', '', '## Requisitos', '', 'A tela lista os itens.', '', '## Design', '', 'Uma tabela.', '', '## Perguntas em aberto', '', 'Nenhuma.', ''].join('\n');
const PT_FIXED = PT.replace('Uma tabela.', 'Uma tabela simples.');

const change = { commit: 'c1aaaaaaaa', messageId: 'm1', subject: 'Add the scope', undone: false };
const run = (translation) => DocsChanges.items({ changes: [change], unreviewed: [change.commit], reads: { [change.commit]: { before: EN_BEFORE, after: EN_AFTER, translation } } });

test('#569 a section the source added and the pt-BR has not yet is one item, the later sections none', () => {
  const list = run({ before: PT, after: PT });
  assert.deepEqual(list.map((i) => [i.sectionTitle, !!i.translationOnly]), [['Scope', false]], 'only the section the request added');
  assert.deepEqual(DocsChanges.pending(list), { [list[0].section]: 1 }, 'one change to review');
});

test('#569 with the translation behind, a pt-BR edit in the same change is not paired by the source\'s index', () => {
  const list = run({ before: PT, after: PT_FIXED });
  assert.deepEqual(list.map((i) => i.sectionTitle), ['Scope'], 'no section is guessed from a shifted pt-BR');
});

test('#569 with as many sections, a pt-BR edit alone is still its section\'s item', () => {
  const read = { before: EN_BEFORE, after: EN_BEFORE, translation: { before: PT, after: PT_FIXED } };
  const list = DocsChanges.items({ changes: [change], unreviewed: [change.commit], reads: { [change.commit]: read } });
  assert.deepEqual(list.map((i) => [i.sectionTitle, !!i.translationOnly]), [['Design', true]]);
  assert.deepEqual(list[0].translation, { before: 'Uma tabela.', after: 'Uma tabela simples.' });
});
