// #381 the issue filer and the issue-writing skills write dependency links as `## Depends on` / `## Blocks`
// sections. Acceptance test, written before the code.
// Seam: the bundled workflow YAML (through the engine's workflow loader) and the skills' SKILL.md text.
// The interface this test assumes: write-doc.yaml's `file_issues` prompt names '## Depends on' (links from the plan's
// order of work); skills issue-creator-gh, issue-creator-gl and issue-writing name '## Depends on' and '## Blocks'.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');

test('#381 write-doc.yaml: the file_issues prompt asks for a "## Depends on" section', () => {
  const wf = loadWorkflow(path.join(ROOT, 'workflows', 'write-doc.yaml'));
  const step = (wf.steps || []).find((s) => s.id === 'file_issues');
  assert.deepEqual([typeof step?.prompt, String(step?.prompt || '').includes('## Depends on')], ['string', true]);
});

for (const skill of ['issue-creator-gh', 'issue-creator-gl', 'issue-writing']) {
  test(`#381 skills/${skill}/SKILL.md names the "## Depends on" and "## Blocks" sections`, () => {
    const text = fs.readFileSync(path.join(ROOT, 'skills', skill, 'SKILL.md'), 'utf8');
    assert.deepEqual([text.includes('## Depends on'), text.includes('## Blocks')], [true, true]);
  });
}
