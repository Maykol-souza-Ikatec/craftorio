// #197 Sync a fork with the original: the project page's texts are in both catalogs (packages/shared/i18n/en.json,
// pt-BR.json). Acceptance tests written before the code. Assumed keys (under `project.*`, the page's prefix):
//   project.upstream_behind  { one, other }: "Behind the original by {count} commit(s)"
//   project.upstream_ahead   { one, other }: the fork's own commits not in the original ("{count} commit(s) ahead")
//   project.sync_fork        "Sync with the original" (the button and the ⋮ menu entry)
//   project.sync_fork_not_behind  the disabled button's reason (the fork is not behind the original)
const test = require('node:test');
const assert = require('node:assert/strict');
const en = require('../i18n/en.json');
const pt = require('../i18n/pt-BR.json');

const PLURAL = ['project.upstream_behind', 'project.upstream_ahead'];
const PLAIN = ['project.sync_fork', 'project.sync_fork_not_behind'];
const filled = (v) => typeof v === 'string' && v.trim() !== '';

test('#197 i18n: the sync texts exist in en.json and pt-BR.json, none empty, counts with one/other', () => {
  const missing = (cat) => [
    ...PLAIN.filter((k) => !filled(cat[k])),
    ...PLURAL.filter((k) => !(filled(cat[k]?.one) && filled(cat[k]?.other) && cat[k].other.includes('{count}'))),
  ];
  assert.deepEqual([missing(en), missing(pt)], [[], []]);
});

test('#197 i18n: the English texts read "Sync with the original" and "Behind the original by N commits"', () => {
  assert.equal(en['project.sync_fork'], 'Sync with the original');
  assert.equal(en['project.upstream_behind']?.other, 'Behind the original by {count} commits');
});
