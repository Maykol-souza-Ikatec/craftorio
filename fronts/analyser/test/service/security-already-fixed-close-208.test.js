// #208 (round 2, review finding 4): a real Security run that ended at confirm_finding as already fixed closes its local
// issue with `closedBy: { runId, commit }` (the base's commit the tools read), as #73's local merge does, and pushes
// backlog:changed; a platform issue stays open (the app closes no platform issue, decisions.md #208); a simulated run
// closes nothing; a run that went on to a fix (final_check) is not "already fixed". Seam: the Security channel's
// 'run:event' listener through makeService (CRAFTORIO_SIMULATION_ONLY: security:run reads security-demo.js's recorded
// outputs), with the finished run's summary as workflow.js writes it (security-default-branch-169.test.js endRun).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const localBacklog = require('@craftorio/engine/domains/backlog/local-backlog');
const { makeService, gitRepo } = require('@craftorio/engine/test/service/helpers');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(100)) if (check()) return true;
  return check();
}

async function setup(t) {
  const { service, api } = makeService(t, { repoVisibility: async () => 'private' });
  const ws = service.workspace();
  const { dir } = gitRepo(t);
  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'fixed208', folder: dir });
  const projectId = p.id;
  await api['security:run']({ projectId });
  const { findings } = await api['security:findings']({ projectId });
  const finding = findings.find((f) => f.kind === 'dependency') || findings[0];
  const changed = [];
  service.events.on('backlog:changed', (e) => changed.push(e));
  const issue = localBacklog.createLocalIssue(ws.backlog, projectId, { title: `Security: ${finding.package || finding.id}` });
  // the backlog folder's watcher reports that write: wait for it, then count only what the run's end pushes
  await until(() => changed.length > 0, 3000);
  await pause(300);
  changed.length = 0;
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
  let seq = 0;
  // a Security run that ended: its summary (workflow.js) pushed as workflow.finished
  function endRun({ steps = { confirm_finding: { visits: 1, output: { status: 'pass' } } }, status = 'success', mock = false, issues = [{ number: issue.number, url: null, local: true }], findingIds = [finding.id] } = {}) {
    const runId = `20261201-1700${String(++seq).padStart(2, '0')}-fix208r${seq}`;
    const summary = {
      run_id: runId, workflow: 'security', project_id: projectId, status, mock, issues, steps, outputs: {},
      inputs: { kind: 'dependency', tool: (finding.tools || [])[0], findings: findingIds, repo_path: dir },
      started_at: new Date(Date.now() - 5000).toISOString(), finished_at: new Date().toISOString(), sessions: [],
    };
    fs.mkdirSync(path.join(ws.runs, runId), { recursive: true });
    fs.writeFileSync(path.join(ws.runs, runId, 'summary.json'), JSON.stringify(summary));
    service.events.emit('run:event', { type: 'workflow.finished', run_id: runId, status, summary });
    return runId;
  }
  const issueOf = (number) => (localBacklog.readLocalIssues(ws.backlog, projectId) || []).find((i) => i.number === number);
  return { ws, projectId, issue, issueOf, endRun, changed, head };
}

test('#208 a real Security run already fixed closes its local issue with the run and the base commit, and says the backlog changed', async (t) => {
  const s = await setup(t);
  const runId = s.endRun();
  assert.equal(await until(() => s.issueOf(s.issue.number)?.state === 'closed'), true, `closed: ${JSON.stringify(s.issueOf(s.issue.number))}`);
  assert.deepEqual(s.issueOf(s.issue.number).closedBy, { runId, commit: s.head });
  assert.equal(await until(() => s.changed.some((e) => e.projectId === s.projectId && e.file === 'local-issues')), true, JSON.stringify(s.changed));
});

test('#208 the local issue closes with the base HEAD even when no tool of the finding can run again', async (t) => {
  const s = await setup(t);
  // a finding the store does not know: nothing to scan again, the run still proved the finding gone
  const runId = s.endRun({ findingIds: ['ffffffffffffffff'] });
  assert.equal(await until(() => s.issueOf(s.issue.number)?.state === 'closed'), true);
  assert.deepEqual(s.issueOf(s.issue.number).closedBy, { runId, commit: s.head });
});

test('#208 an already fixed run never closes a platform issue, even when a local issue has its number', async (t) => {
  const s = await setup(t);
  s.endRun({ issues: [{ number: s.issue.number, url: `https://github.com/acme/demo-app/issues/${s.issue.number}` }] });
  await pause(1500);
  assert.equal(s.issueOf(s.issue.number).state, 'open');
  assert.equal(s.changed.some((e) => e.file === 'local-issues'), false, JSON.stringify(s.changed));
});

test('#208 a simulated run, a failed run or a run that went on to a fix closes nothing', async (t) => {
  const s = await setup(t);
  s.endRun({ mock: true });
  s.endRun({ status: 'failed' });
  s.endRun({ steps: { confirm_finding: { visits: 1, output: { status: 'fail' } }, fix_dependency: { visits: 1, output: {} }, final_check: { visits: 1, output: { status: 'pass' } } } });
  await pause(1500);
  assert.equal(s.issueOf(s.issue.number).state, 'open');
  assert.equal(s.changed.some((e) => e.file === 'local-issues'), false);
});
