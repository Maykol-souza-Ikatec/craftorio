// #257: architecture:report gives each gone finding (in the previous report, no longer in the latest) the commit of
// the report it came from (reportCommit), so the Quality tab's file view reads its file as that analysis read it.
// Seam: the whole service in a simulation (test/service/helpers.js makeService), two reports saved with
// oracle-architecture.js saveReport.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const arch = require('../../domains/oracle/oracle-architecture');
const { makeService } = require('../service/helpers');

const OLD = { kind: 'god-file', title: 'The old loop did too much.', severity: 'medium', files: [{ path: 'src/old.js', lines: '4-5' }], evidence: 'Old.', refactor: 'Split it.' };
const KEPT = { kind: 'duplicated-rule', title: 'The rule is written twice.', severity: 'low', files: [{ path: 'src/a.js', lines: '2-3' }], evidence: 'Two copies.', refactor: 'Keep one.' };
const PREVIOUS = 'a1'.repeat(20);
const LATEST = 'b2'.repeat(20);

function report(date, commit, findings) {
  return { date, head: commit ? { commit } : null, branch: 'main', costUsd: 0, simulated: true, report: { summary: 'A small project.', areas: [], findings } };
}

async function projectWith(t, previousCommit) {
  const { service, api } = makeService(t);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gone-commit-257-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { id } = await api['projects:create']({ name: 'gone-commit', folder });
  const root = path.join(service.workspace().root, 'architecture');
  arch.saveReport(root, id, report('2026-11-01T10:00:00.000Z', previousCommit, [OLD, KEPT]));
  arch.saveReport(root, id, report('2026-11-20T10:00:00.000Z', LATEST, [KEPT]));
  return { api, id };
}

test('#257 architecture:report gives a gone finding the previous report\'s commit; the latest findings keep the report\'s head', { timeout: 60000 }, async (t) => {
  const { api, id } = await projectWith(t, PREVIOUS);
  const view = await api['architecture:report']({ projectId: id });
  assert.equal(view.report.head.commit, LATEST);
  assert.deepEqual(view.gone.map((f) => [f.title, f.reportCommit]), [[OLD.title, PREVIOUS]]);
  assert.deepEqual(view.findings.map((f) => f.title), [KEPT.title]);
});

test('#257 architecture:report: a previous report with no commit gives its gone findings reportCommit null', { timeout: 60000 }, async (t) => {
  const { api, id } = await projectWith(t, null);
  const view = await api['architecture:report']({ projectId: id });
  assert.deepEqual(view.gone.map((f) => [f.title, f.reportCommit ?? null]), [[OLD.title, null]]);
});
