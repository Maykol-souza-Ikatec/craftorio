// #159: the skills of the Security workflow (workflows/security.yaml). Acceptance tests written before the code.
// Contract: skills/security-fix/SKILL.md (the security fixer: one section per kind of finding) and
// skills/dependency-audit-policy/SKILL.md (already shared by the build-audit-<language> skills) gains the
// policy of a security fix: a major upgrade is tried apart and decided by the owner (take it, or accept the
// risk with a reason), and a fix is followed by a patch release suggestion.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SKILLS = path.join(__dirname, '..', 'skills');
const read = (name) => fs.readFileSync(path.join(SKILLS, name, 'SKILL.md'), 'utf8');
const frontmatter = (text) => /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] || '';

test('#159 skills/security-fix exists, named in its frontmatter, with a description', () => {
  const head = frontmatter(read('security-fix'));
  assert.match(head, /^name: security-fix$/m);
  assert.match(head, /^description: \S/m);
});

test('#159 the security fixer covers each kind: dependency, code, secret, malicious package', () => {
  const body = read('security-fix');
  assert.match(body, /dependenc/i);
  assert.match(body, /rule/i, 'a code finding: the tool\'s own rule');
  assert.match(body, /exploit/i, 'a code finding: an exploit test when one can be written');
  assert.match(body, /environment variable|secret store/i, 'a secret: replaced');
  assert.match(body, /rotat|revoke/i, 'a secret: rotated');
  assert.match(body, /malicious/i);
  assert.match(body, /install script/i);
  assert.match(body, /lock ?file/i);
});

test('#159 the dependency audit policy says how a major upgrade is decided and suggests a patch release', () => {
  const body = read('dependency-audit-policy');
  assert.match(body, /major upgrade/i);
  assert.match(body, /accept(ed|ing)? the risk/i);
  assert.match(body, /reason/i);
  assert.match(body, /patch release/i);
});
