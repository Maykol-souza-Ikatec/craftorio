// #381 the agents see the issues' dependency links: the Product Owner's backlog report has a "## Dependencies"
// section, a group run's task says which issue comes after which, and the PO files a draft's dependencies as a
// `## Depends on` section of the issue body. Acceptance test, written before the code.
// Seams: product-owner.js backlogReport (as po-local-issue-keys-207.test.js), backlog.runInputs(item, wf, folder)
// (as security-neutral-run-158.test.js) and productOwner.fileSpec with a fake exec (as po-file-spec-670.test.js).
// The interface this test assumes: backlogReport adds '## Dependencies' with dependencyMap's text ('#362 after #328');
// runInputs of a group item puts that text in inputs.task; a spec draft with `dependsOn: [328]` is filed with a body
// holding '## Depends on' and '- #328'.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const productOwner = require('../../domains/po/product-owner');
const backlog = require('../../domains/backlog/backlog');

const REPO = 'https://github.com/o/r';
const WORKFLOWS = [{ file: 'feature.yaml', name: 'feature', inputs: { task: {} } }];
const DEPENDS = '## Problem\nThe second part.\n\n## Depends on\n- #328\n';
const open = (number, body, links) => ({ number, url: `${REPO}/issues/${number}`, state: 'open', title: `Issue ${number}`, labels: [], body, ...(links ? { links } : {}) });

test('#381 backlogReport: open issues with links give a "## Dependencies" section saying "#362 after #328"', () => {
  const issues = [open(328, '## Problem\nFirst.', { dependsOn: [], blocks: [362] }), open(362, DEPENDS, { dependsOn: [328], blocks: [] })];
  const report = productOwner.backlogReport({ data: { projectId: 'p', issues }, workflows: WORKFLOWS });
  const section = report.split('## Dependencies')[1]?.split(/\n## /)[0] || '';
  assert.equal(section.includes('#362 after #328'), true, report);
});

test('#381 runInputs: a group run\'s task says "#362 after #328" when #362 depends on #328', () => {
  const item = { title: 'Stage work', inputs: {}, issues: [
    { number: 328, title: 'First', url: `${REPO}/issues/328`, body: 'First part.', labels: [] },
    { number: 362, title: 'Second', url: `${REPO}/issues/362`, body: DEPENDS, labels: [] },
  ] };
  const { task } = backlog.runInputs(item, { inputs: { task: {} } }, '/work/demo');
  assert.equal(String(task).includes('#362 after #328'), true);
});

// the CLI boundary of fileSpec: records the body of each issue CREATE call only (a later native link call,
// writeIssueLinks' `gh api ...`, or a view/edit, is answered but not counted)
function filingCli() {
  const bodies = [];
  const exec = async (cli, args) => {
    if (!(args.includes('issue') && args.includes('create'))) return '{"id": 9328, "number": 328, "iid": 328, "body": ""}';
    const i = args.indexOf('--body-file');
    bodies.push(i >= 0 ? fs.readFileSync(args[i + 1], 'utf8') : String(args[args.indexOf('--body') + 1] ?? args[args.indexOf('--description') + 1]));
    return `${REPO}/issues/41\n`;
  };
  return { bodies, exec };
}

test('#381 fileSpec: a draft that depends on #328 is filed with a "## Depends on" section listing "- #328"', async (t) => {
  const AT = '2026-12-08T10:00:00.000Z';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-381-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const backlogDir = path.join(dir, 'backlog');
  fs.mkdirSync(backlogDir, { recursive: true });
  const spec = { item: 'links', issues: [{ title: 'Second part', body: '- [ ] Do the second part', dependsOn: [328] }], coverage: { ok: true, covered: [], missing: [], later: [], errors: [] } };
  fs.writeFileSync(path.join(backlogDir, 'demo.po.jsonl'), `${JSON.stringify({ ts: AT, role: 'po', text: '', answer: { summary: '', groups: [], conflicts: [], enrich: [], spec } })}\n`);
  const { bodies, exec } = filingCli();
  await productOwner.fileSpec({ backlogDir, projectId: 'demo', runsDir: path.join(dir, 'runs'), at: AT, preview: false, platform: 'github', repo: REPO, exec });
  assert.deepEqual([bodies.length, /## Depends on\s*\n- #328/.test(bodies[0] || '')], [1, true]);
});

// added after the review: a draft whose body already holds the sections, with no dependsOn field, keeps them
test('#381 fileSpec: a draft body that already has "## Depends on" and "## Blocks" is filed with both sections kept', async (t) => {
  const AT = '2026-12-08T10:00:00.000Z';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-381-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const backlogDir = path.join(dir, 'backlog');
  fs.mkdirSync(backlogDir, { recursive: true });
  const body = '- [ ] Do the second part\n\n## Depends on\n- #328\n\n## Blocks\n- #364\n';
  const spec = { item: 'links', issues: [{ title: 'Second part', body }], coverage: { ok: true, covered: [], missing: [], later: [], errors: [] } };
  fs.writeFileSync(path.join(backlogDir, 'demo.po.jsonl'), `${JSON.stringify({ ts: AT, role: 'po', text: '', answer: { summary: '', groups: [], conflicts: [], enrich: [], spec } })}\n`);
  const { bodies, exec } = filingCli();
  await productOwner.fileSpec({ backlogDir, projectId: 'demo', runsDir: path.join(dir, 'runs'), at: AT, preview: false, platform: 'github', repo: REPO, exec });
  const filed = bodies[0] || '';
  assert.deepEqual([bodies.length, /## Depends on\s*\n- #328/.test(filed), /## Blocks\s*\n- #364/.test(filed)], [1, true, true]);
});
