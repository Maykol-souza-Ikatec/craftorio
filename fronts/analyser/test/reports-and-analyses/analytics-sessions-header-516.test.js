// #516: Analytics › Usage › Sessions: every column title of the sessions table is a label of its own.
// The "Active" column reused analytics.active, a fragment written for the "Work" card's sentence
// ("avg session 29m50s (active 19m53s)"), so its header read "(ACTIVE" / "(ATIVO" with a stray
// parenthesis. The table's head is read from sessionsTable's source (views/analytics/analytics.js, a
// closure of the screen) and each key it names is looked up in every catalogue.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), rel);

const SOURCE = fs.readFileSync(pageFileOf('views/analytics/analytics.js'), 'utf8');
const I18N = path.dirname(require.resolve('@craftorio/shared/i18n/en.json'));
const CATALOGUES = fs.readdirSync(I18N).filter((f) => f.endsWith('.json'));

function headKeys() {
  const fn = /function sessionsTable\(list\) \{[\s\S]*?\n {2}\}/.exec(SOURCE);
  assert.ok(fn, 'sessionsTable not found in views/analytics/analytics.js: the source moved');
  const head = /<thead>([\s\S]*?)<\/thead>/.exec(fn[0]);
  assert.ok(head, 'the sessions table has a <thead>');
  return [...head[1].matchAll(/\bt\('([\w.]+)'\)/g)].map((m) => m[1]);
}

const balanced = (s) => {
  let depth = 0;
  for (const c of s) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) return false;
  }
  return depth === 0;
};

test('#516 the sessions table\'s column titles are whole labels in every language (no stray parenthesis)', () => {
  const keys = headKeys();
  assert.ok(keys.length >= 10, `the head names its columns (${keys.join(', ')})`);
  const bad = [];
  for (const file of CATALOGUES) {
    const cat = JSON.parse(fs.readFileSync(path.join(I18N, file), 'utf8'));
    for (const key of keys) if (typeof cat[key] === 'string' && !balanced(cat[key])) bad.push(`${file} ${key}: "${cat[key]}"`);
  }
  assert.deepEqual(bad, [], 'a column title with an unbalanced parenthesis');
});
