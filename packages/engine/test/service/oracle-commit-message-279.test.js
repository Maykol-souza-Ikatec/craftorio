// #279, service level: the Supervisor's `workflow.commit` (packages/engine/service/areas/oracle.js) commits only
// a Conventional Commit message (`type(scope)!: subject (#n)`): another message is refused with the expected form
// and nothing is written; a project that keeps its own convention (`.craftorio/project.yaml`
// `commit_convention: free`) commits any message. Through supervisor:request, simulated (mock: true): the
// message is checked before the preview, so no file is written. No model, no gh.
process.env.CRAFTORIO_MOCK_DELAY_SCALE ??= '0.05';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeService } = require('./helpers');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

async function project(t, api, { projectYaml } = {}) {
  const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-commit-279-')));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 3 }));
  git(folder, 'init', '-q');
  fs.writeFileSync(path.join(folder, 'README.md'), '# demo\n');
  if (projectYaml) {
    fs.mkdirSync(path.join(folder, '.craftorio'));
    fs.writeFileSync(path.join(folder, '.craftorio', 'project.yaml'), projectYaml);
  }
  git(folder, 'add', '-A');
  git(folder, 'commit', '-q', '-m', 'chore: base');
  const p = await api['projects:create']({ name: 'demo', folder });
  return { p, folder };
}
const commitRequest = (api, p, message, ref) => api['supervisor:request']({
  kind: 'workflow.commit', params: { projectId: p.id, message, files: [{ path: 'workflows/fix.yaml', content: 'x: 1\n' }] },
  reason: 'test', from: 'oracle', ref, mock: true,
});

test('#279 workflow.commit refuses a message that is not a Conventional Commit, naming it and the expected form', async (t) => {
  const { api } = makeService(t);
  const { p, folder } = await project(t, api);
  const out = await commitRequest(api, p, 'Fix the workflow', 'oracle-279-1');
  assert.equal(out.ok, false, JSON.stringify(out));
  assert.match(String(out.error), /Fix the workflow/);
  assert.match(String(out.error), /type\(scope\)!?: subject/);
  assert.equal(fs.existsSync(path.join(folder, 'workflows', 'fix.yaml')), false, 'nothing written');
});

test('#279 workflow.commit accepts a Conventional Commit message', async (t) => {
  const { api } = makeService(t);
  const { p } = await project(t, api);
  const out = await commitRequest(api, p, 'fix(workflows): route a failed check back to develop', 'oracle-279-2');
  assert.equal(out.ok, true, JSON.stringify(out));
});

test('#279 workflow.commit accepts any message in a project that keeps its own convention', async (t) => {
  const { api } = makeService(t);
  const { p } = await project(t, api, { projectYaml: 'commit_convention: free\n' });
  const out = await commitRequest(api, p, 'Fix the workflow', 'oracle-279-3');
  assert.equal(out.ok, true, JSON.stringify(out));
});
