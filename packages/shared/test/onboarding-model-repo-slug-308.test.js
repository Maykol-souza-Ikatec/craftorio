// #308 the one rule for a repository written in a manifest's docs.repo (a GitHub <owner>/<name> or a git URL),
// shared by the engine and the screens: packages/shared/onboarding-model.js isRepoSlug, repoCloneUrl, repoShortName.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isRepoSlug, repoCloneUrl, repoShortName } = require('../onboarding-model');

test('#308 isRepoSlug: <owner>/<name> only, trimmed; a bare name, a URL or a deeper path is not one', () => {
  const yes = ['eduardogalbiati/craftorio-docs', '  owner/repo.name  ', 'o_1/r-2'];
  const no = ['craftorio-docs', 'https://github.com/o/r', 'a/b/c', 'o/r x', '', null, undefined, 'git@github.com:o/r.git'];
  assert.deepEqual(yes.map(isRepoSlug), [true, true, true]);
  assert.deepEqual(no.map(isRepoSlug), no.map(() => false));
});

test('#308 repoCloneUrl: a slug is GitHub\'s https URL (one .git), a URL stays as written', () => {
  assert.equal(repoCloneUrl('eduardogalbiati/craftorio-docs'), 'https://github.com/eduardogalbiati/craftorio-docs.git');
  assert.equal(repoCloneUrl(' o/r.git '), 'https://github.com/o/r.git');
  assert.equal(repoCloneUrl('git@github.com:o/r.git'), 'git@github.com:o/r.git');
  assert.equal(repoCloneUrl('file:///home/u/craftorio-docs'), 'file:///home/u/craftorio-docs');
  assert.equal(repoCloneUrl(null), '');
});

test('#308 repoShortName: the last part without .git, a query or a trailing slash', () => {
  assert.equal(repoShortName('eduardogalbiati/craftorio-docs'), 'craftorio-docs');
  assert.equal(repoShortName('https://github.com/o/craftorio-docs.git/'), 'craftorio-docs');
  assert.equal(repoShortName('git@github.com:o/Docs.git'), 'Docs');
  assert.equal(repoShortName('https://host/o/r?x=1#y'), 'r');
  assert.equal(repoShortName(''), '');
});
