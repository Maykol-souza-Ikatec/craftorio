// @ts-check
// #155 (Security tab phase 2): which of the phase-2 tools apply to a project, read by security-tools.js detect() and
// toolsFor() on real (temporary) project folders, and that they run now instead of being listed as "soon":
// - Semgrep: a project with code in any language (Python, Go...), never a folder of documents only;
// - Trivy: a Dockerfile or infrastructure as code (Terraform's main.tf, a docker-compose file), never package.json alone;
// - zizmor and actionlint (a new tool id): a project with .github/workflows/*.yml;
// - Electronegativity: an `electron` dependency in package.json (devDependencies too);
// - the phase-2 rows have `soon: false` and are in runnableIds(); the phase-3 tools (Scorecard...) stay "soon".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tools = require('../../domains/security/security-tools');

const PHASE_2 = ['semgrep', 'trivy', 'zizmor', 'actionlint', 'electronegativity'];

// a temporary project folder holding `files` ({ 'relative/path': content })
function projectWith(files) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-sec155-'));
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(folder, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return folder;
}
const cleanup = (folder) => fs.rmSync(folder, { recursive: true, force: true });

// the row of tool `id` for the project of `files`
function rowFor(files, id) {
  const folder = projectWith(files);
  try {
    return tools.toolsFor(tools.detect({ folder })).find((t) => t.id === id) || null;
  } finally {
    cleanup(folder);
  }
}
const applies = (files, id) => rowFor(files, id)?.applies ?? null;

test('#155 Semgrep applies to a Python-only project and to a Go project, not to a folder of documents', () => {
  assert.equal(applies({ 'app.py': 'print("hi")\n', 'requirements.txt': 'flask==2.0.0\n' }, 'semgrep'), true, 'Python');
  assert.equal(applies({ 'go.mod': 'module example.com/x\n', 'main.go': 'package main\n' }, 'semgrep'), true, 'Go');
  assert.equal(applies({ 'README.md': '# docs\n', 'docs/guide.md': 'text\n' }, 'semgrep'), false, 'documents only');
});

test('#155 Trivy applies with a Dockerfile, with a Terraform main.tf and with a docker-compose file, not with package.json alone', () => {
  assert.equal(applies({ Dockerfile: 'FROM node:20\n' }, 'trivy'), true, 'Dockerfile');
  assert.equal(applies({ 'main.tf': 'resource "aws_s3_bucket" "b" {}\n' }, 'trivy'), true, 'Terraform');
  assert.equal(applies({ 'docker-compose.yml': 'services:\n  web:\n    image: nginx\n' }, 'trivy'), true, 'docker-compose');
  assert.equal(applies({ 'package.json': '{"name":"x","dependencies":{"express":"4.0.0"}}' }, 'trivy'), false, 'package.json alone');
});

test('#155 zizmor and actionlint apply with .github/workflows/ci.yml, not without', () => {
  const ci = { '.github/workflows/ci.yml': 'on: push\njobs:\n  b:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n' };
  const none = { 'README.md': '# x\n', '.github/CODEOWNERS': '* @o\n' };
  for (const id of ['zizmor', 'actionlint']) {
    assert.equal(applies(ci, id), true, `${id} with a workflow`);
    assert.equal(applies(none, id), false, `${id} without a workflow`);
  }
});

test('#155 Electronegativity applies with electron in devDependencies, not without', () => {
  assert.equal(applies({ 'package.json': '{"name":"x","devDependencies":{"electron":"28.0.0"}}' }, 'electronegativity'), true);
  assert.equal(applies({ 'package.json': '{"name":"x","dependencies":{"express":"4.0.0"}}' }, 'electronegativity'), false);
});

test('#155 the phase-2 rows run now (soon: false) and are runnable; actionlint is a tool', () => {
  const rows = tools.toolsFor(tools.detect({ folder: '' }));
  const soon = Object.fromEntries(PHASE_2.map((id) => [id, rows.find((r) => r.id === id)?.soon ?? null]));
  assert.deepEqual(soon, { semgrep: false, trivy: false, zizmor: false, actionlint: false, electronegativity: false });
  const runnable = tools.runnableIds();
  assert.deepEqual(PHASE_2.filter((id) => !runnable.includes(id)), []);
  const actionlint = tools.toolOf('actionlint');
  assert.ok(actionlint, 'toolOf(actionlint)');
  assert.deepEqual({ cli: actionlint.cli, phase: actionlint.phase }, { cli: 'actionlint', phase: 2 });
});

test('#155 the phase-3 tools stay soon and are not runnable', () => {
  const rows = tools.toolsFor(tools.detect({ folder: '' }));
  assert.equal(rows.find((r) => r.id === 'scorecard')?.soon, true);
  const runnable = tools.runnableIds();
  assert.deepEqual(['scorecard', 'licenses', 'zap-baseline'].filter((id) => runnable.includes(id)), []);
});
