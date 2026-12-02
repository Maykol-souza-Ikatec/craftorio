// #812 the PRs / MRs screen's texts are in both catalogs (packages/shared/i18n/en.json, pt-BR.json). Acceptance
// tests written before the code. Keys (under `pulls.*`, the screen's folder name):
//   pulls.menu_prs "PRs", pulls.menu_mrs "MRs" (the menu entry on GitHub / GitLab),
//   pulls.empty_none, pulls.empty_no_remote, pulls.empty_no_cli (the empty states).
// #231: the old list's keys (pulls.group_*, pulls.project_unreadable, pulls.open_run) are no longer required: the
// new screen's groups, its error and its "Open the run" are pulls_preview.* texts.
const test = require('node:test');
const assert = require('node:assert/strict');
const en = require('../i18n/en.json');
const pt = require('../i18n/pt-BR.json');

const KEYS = ['menu_prs', 'menu_mrs', 'empty_none', 'empty_no_remote', 'empty_no_cli'].map((k) => `pulls.${k}`);

test('#812 i18n: the screen\'s keys exist in en.json and pt-BR.json, none empty', () => {
  const missing = (cat) => KEYS.filter((k) => typeof cat[k] !== 'string' || !cat[k].trim());
  assert.deepEqual([missing(en), missing(pt)], [[], []]);
});

test('#812 i18n: the menu reads PRs / MRs in English', () => {
  assert.deepEqual(['menu_prs', 'menu_mrs'].map((k) => en[`pulls.${k}`]), ['PRs', 'MRs']);
});
