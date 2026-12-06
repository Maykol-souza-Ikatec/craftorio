// #647 Write doc phase 1: the Documents screen's texts (packages/shared/i18n/*.json, flat dotted keys):
// the menu label nav.docs and the screen's docs.* keys, each with its pt-BR translation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', `${lang}.json`), 'utf8'));
const docsKeys = (c) => Object.keys(c).filter((k) => k.startsWith('docs.'));

test('#647 the English catalog labels the Documents menu entry', () => {
  assert.equal(catalog('en')['nav.docs'], 'Documents');
});

test('#647 the English catalog has the Documents screen\'s docs.* texts', () => {
  assert.equal(docsKeys(catalog('en')).length > 0, true);
});

test('#647 the pt-BR catalog translates nav.docs and every docs.* key of the English one', () => {
  const en = catalog('en');
  const pt = catalog('pt-BR');
  const keys = ['nav.docs', ...docsKeys(en)];
  assert.equal(keys.length > 1, true, 'no docs.* key in en.json');
  // A plural key (#327: docs.decisions_record, #331: docs.signoff_accept_create) is an object of forms:
  // each pt-BR form is filled, and each English form has its pt-BR text.
  const translated = (v) => (typeof v === 'string' ? v.trim() !== ''
    : !!v && typeof v === 'object' && Object.keys(v).length > 0 && Object.values(v).every((f) => typeof f === 'string' && f.trim() !== ''));
  assert.deepEqual(keys.filter((k) => !translated(pt[k])), []);
  assert.deepEqual(keys.filter((k) => en[k] && typeof en[k] === 'object' && (typeof pt[k] !== 'object'
    || Object.keys(en[k]).some((f) => !(f in pt[k])))), []);
});
