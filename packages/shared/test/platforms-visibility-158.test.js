// #158: the platform adapters read a repository's visibility from `repoInfoCommand`'s answer (parseVisibility) and
// GitHub creates a private security advisory (advisoryCreateCommand); GitLab has no advisory.
const test = require('node:test');
const assert = require('node:assert/strict');

const github = () => require('../platforms/github');
const gitlab = () => require('../platforms/gitlab');

test('#158 GitHub parseVisibility: the visibility field, else the private boolean, else null', () => {
  const parse = github().parseVisibility;
  assert.equal(parse({ visibility: 'public' }), 'public');
  assert.equal(parse({ visibility: 'internal', private: true }), 'internal', 'the visibility field wins');
  assert.equal(parse({ private: true }), 'private');
  assert.equal(parse({ private: false }), 'public');
  assert.equal(parse({}), null);
  assert.equal(parse(null), null);
});

test('#158 GitLab parseVisibility: its visibility field, else null', () => {
  const parse = gitlab().parseVisibility;
  assert.equal(parse({ visibility: 'private' }), 'private');
  assert.equal(parse({ visibility: 'public' }), 'public');
  assert.equal(parse({}), null);
  assert.equal(parse(null), null);
});

test('#158 GitHub advisoryCreateCommand: a POST to the repository\'s security-advisories with the draft file', () => {
  const c = github().advisoryCreateCommand({ path: 'acme/demo-app', file: '/ws/security/demo/advisory-draft.json' });
  assert.equal(c.cli, 'gh');
  const line = c.args.join(' ');
  assert.match(line, /^api /);
  assert.match(line, /--method POST/);
  assert.match(line, /repos\/acme\/demo-app\/security-advisories/);
  assert.match(line, /--input \/ws\/security\/demo\/advisory-draft\.json/);
});

test('#158 GitLab offers no advisory command', () => {
  assert.equal(typeof gitlab().advisoryCreateCommand, 'undefined');
});
