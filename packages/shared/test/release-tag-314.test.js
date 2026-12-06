// #314: release-version.js's tag rule, pure: tagPrefixOf (the newest semver tag's prefix) and releaseTag (a name
// typed with or without the prefix gives the same tag; no prefix known: the name as typed).
const test = require('node:test');
const assert = require('node:assert/strict');
const { releaseTag, tagPrefixOf } = require('../release-version');

test('tagPrefixOf: the newest semver tag\'s prefix, skipping tags that are no semver (#314)', () => {
  assert.equal(tagPrefixOf(['v0.2.0', 'v0.1.0']), 'v');
  assert.equal(tagPrefixOf(['1.5.0', '1.4.0']), '');
  assert.equal(tagPrefixOf(['v1.5.0', '1.4.0']), 'v', 'mixed: the newest one\'s');
  assert.equal(tagPrefixOf(['nightly', 'demo@1.0.0']), 'demo@');
  assert.equal(tagPrefixOf(['v2.0.0-rc.1']), 'v', 'a pre-release counts');
  assert.equal(tagPrefixOf(['v01.2.3', 'v1.4']), null, 'no semver after the prefix');
  assert.equal(tagPrefixOf([]), null);
});

test('releaseTag: the prefix on a semver typed with or without it; anything else as typed (#314)', () => {
  assert.equal(releaseTag('0.3.0', 'v'), 'v0.3.0');
  assert.equal(releaseTag(' v0.3.0 ', 'v'), 'v0.3.0');
  assert.equal(releaseTag('v1.6.0', ''), '1.6.0');
  assert.equal(releaseTag('1.0.0', 'demo@'), 'demo@1.0.0');
  assert.equal(releaseTag('demo@1.0.0', 'demo@'), 'demo@1.0.0');
  assert.equal(releaseTag('v1.0.0', 'demo@'), 'demo@1.0.0');
  assert.equal(releaseTag('Sprint 12: beta', 'v'), 'Sprint-12-beta');
  assert.equal(releaseTag('v1.4', 'v'), 'v1.4');
  assert.equal(releaseTag('0.3.0', null), '0.3.0', 'no prefix known: as typed');
  assert.equal(releaseTag('', 'v'), '');
});
