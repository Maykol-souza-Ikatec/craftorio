// #123: the develop prompt keeps a 10% margin under its 40K bound by reading long guidance on demand.
// bug-diagnosis left the developer's inline skills: the developer-self-review skill lists its folder
// (`reads`) and says to read it before a fix, so the only pointer to it must stay. #306: the repository's
// own hero copies of the developer (.craftorio/workflows) are gone; it runs workflows/feature.yaml, whose
// developer the slow size test measures, so the check that the copies matched it is dropped.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');
const { ROOT, SKILLS, flat, skillsPrompt } = require('../reuse-pass-text');

const FEATURE = 'workflows/feature.yaml';

const developerSkills = (file) => {
  const dev = loadWorkflow(path.join(ROOT, ...file.split('/'))).agents?.developer;
  assert.ok(dev, `${file} has a developer agent`);
  return (dev.skills || []).map((s) => (typeof s === 'string' ? s : s.name || s.id)).filter((n) => n && !n.includes('{{'));
};

for (const file of [FEATURE]) {
  test(`#123 the developer of ${file} gets bug-diagnosis on demand, not inline`, () => {
    const names = developerSkills(file);
    const prompt = skillsPrompt(names, 'developer');
    assert.equal(prompt.includes('<skill name="bug-diagnosis"'), false, `${file}: bug-diagnosis is not inlined in the developer's prompt`);
    const folder = path.join(SKILLS, 'bug-diagnosis');
    assert.equal(prompt.includes(folder) || prompt.includes(folder.replace(/\\/g, '/')), true, `${file}: the developer's prompt lists the bug-diagnosis folder to read on demand`);
    assert.match(flat(prompt), /fix[^.]*bug-diagnosis|bug-diagnosis[^.]*fix/i, `${file}: the developer's prompt says to follow bug-diagnosis for a fix`);
  });
}
