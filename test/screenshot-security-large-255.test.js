// #255: `npm run screenshot -- --view project --tab security --mode security-large` seeds a large code package
// (folded to 20 findings, "+ 2 folders", the split hint). The view module (scripts/screenshot/views/project.js)
// must declare the mode, or the screenshot tool refuses it.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../scripts/screenshot');

test('#255 the project view declares the security-large mode', () => {
  const { VIEWS } = load();
  assert.ok(VIEWS.project.modes.includes('security-large'), `project modes: ${VIEWS.project.modes.join(', ')}`);
});

test('#255 --view project --tab security --mode security-large is accepted', () => {
  const { parseArgs } = load();
  const args = parseArgs(['--view', 'project', '--tab', 'security', '--mode', 'security-large']);
  assert.equal(args.view, 'project');
  assert.equal(args.tab, 'security');
  assert.equal(args.mode, 'security-large');
});
