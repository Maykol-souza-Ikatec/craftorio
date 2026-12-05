// #277: the bundled skills that triage and file issues name the `type:<t>` label (one per issue) beside the
// impact / complexity / area labels. Acceptance tests written before the change. Contract (chosen here):
// skills/issue-triage/SKILL.md lists `type:<...>` among its labels with the 11 types; skills/issue-creator-gh and
// skills/issue-creator-gl/SKILL.md say the issue is filed with its `type:` label.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const skill = (name) => fs.readFileSync(path.join(ROOT, 'skills', name, 'SKILL.md'), 'utf8');
const TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];

test('#277 issue-triage lists the type:<t> label next to impact, complexity and area, with the 11 types', () => {
  const src = skill('issue-triage');
  // the paragraph that lists the labels (`impact:<1-5>`, `complexity:<1-5>`, ... `area:...`) names `type:` too
  const paragraphs = src.split(/\n\s*\n/);
  assert.equal(paragraphs.some((p) => /impact:</.test(p) && /complexity:</.test(p) && /area:/.test(p) && /type:/.test(p)), true);
  assert.deepEqual(TYPES.filter((t) => !new RegExp(`\\b${t}\\b`).test(src)), []);
});

test('#277 issue-creator-gh and issue-creator-gl file the issue with its type: label', () => {
  assert.deepEqual(['issue-creator-gh', 'issue-creator-gl'].filter((n) => !/type:/.test(skill(n))), []);
});
