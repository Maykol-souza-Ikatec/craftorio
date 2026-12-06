// #280: the release train and the Releases screen's candidates read the intent (packages/engine/service/areas/releases.js):
// - releaseTrain holds a candidate when only docs shipped since the last stable (the promotion is refused before
//   anything is tagged, the reason says so) and nothing is recorded as stable;
// - a candidate's `stable` version on the screen (listReleases) counts the commits since the last stable, as the
//   promotion does: a feat commit with no typed issue shows the minor the train then promotes.
// Throwaway folders in os.tmpdir(); simulation-only, so no tag is pushed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

const history = (stableCommit, rcCommit) => ({
  releases: [{ version: 'v1.2.0', tag: 'v1.2.0', date: '2026-10-10T10:00:00.000Z', commit: stableCommit, issues: [{ number: 12, title: 'Issue 12' }], runs: ['run-a'], status: 'shipped' }],
  candidates: [{ tag: 'v1.2.1-rc.1', commit: rcCommit, date: '2026-10-12T10:00:00.000Z', runId: 'run-b', issues: [{ number: 15, title: 'Document the flow', labels: ['type:docs'] }] }],
  next: { notes: '' },
});

function workspace(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'svc-train280-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const ws = { root, releases: path.join(root, 'releases'), backlog: path.join(root, 'backlog'), runs: path.join(root, 'runs'), projects: path.join(root, 'projects'), discovery: path.join(root, 'discovery') };
  for (const d of Object.values(ws)) fs.mkdirSync(d, { recursive: true });
  return ws;
}
function setup(ws, { folder, hist, base }) {
  fs.writeFileSync(path.join(ws.projects, 'p1.json'), JSON.stringify({ name: 'demo', folder }));
  fs.writeFileSync(path.join(ws.releases, 'p1.json'), JSON.stringify(hist));
  const svc = require('../../service/areas/releases')({ ws, active: new Map(), notify: () => {}, baseCheckState: () => base });
  const stable = () => svc.listReleases({ projectId: 'p1' }).releases.filter((r) => r.status === 'shipped' || !r.status).map((r) => r.tag || r.version);
  return { svc, stable };
}
function simulation(t) {
  const before = process.env.CRAFTORIO_SIMULATION_ONLY;
  process.env.CRAFTORIO_SIMULATION_ONLY = '1';
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_SIMULATION_ONLY; else process.env.CRAFTORIO_SIMULATION_ONLY = before; });
}
// a repository with the stable tag v1.2.0 and one commit `message` after it: { folder, stableCommit, rcCommit }
function repoAfterStable(ws, message) {
  const folder = path.join(ws.root, 'repo');
  fs.mkdirSync(folder);
  git(folder, 'init', '-q');
  fs.writeFileSync(path.join(folder, 'a.txt'), 'a\n');
  git(folder, 'add', '-A');
  git(folder, 'commit', '-q', '-m', 'base');
  git(folder, 'tag', 'v1.2.0');
  const stableCommit = git(folder, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(folder, 'b.txt'), 'b\n');
  git(folder, 'add', '-A');
  git(folder, 'commit', '-q', '-m', message);
  return { folder, stableCommit, rcCommit: git(folder, 'rev-parse', 'HEAD') };
}

test('#280 train: only docs since the last stable holds the candidate with the reason, and nothing is promoted', async (t) => {
  simulation(t);
  const ws = workspace(t);
  const { folder, stableCommit, rcCommit } = repoAfterStable(ws, 'docs: the release flow');
  const { svc, stable } = setup(ws, { folder, hist: history(stableCommit, rcCommit), base: { commit: rcCommit, status: 'green' } });
  const out = await svc.releaseTrain('p1', { allowed: ['promote-release'] });
  assert.equal(out.action, 'hold');
  assert.equal(out.rc, 'v1.2.1-rc.1');
  assert.match(out.reason, /Nothing to release/);
  assert.deepEqual(stable(), ['v1.2.0']);
});

test('#280 Releases screen: a feat commit since the last stable gives the candidate the minor the train promotes', async (t) => {
  simulation(t);
  const ws = workspace(t);
  const { folder, stableCommit, rcCommit } = repoAfterStable(ws, 'feat: export runs');
  const { svc } = setup(ws, { folder, hist: history(stableCommit, rcCommit), base: { commit: rcCommit, status: 'green' } });
  const shown = svc.listReleases({ projectId: 'p1' }).candidates.find((c) => c.tag === 'v1.2.1-rc.1');
  assert.equal(String(shown?.stable || '').replace(/^v/, ''), '1.3.0');
  const out = await svc.releaseTrain('p1', { allowed: ['promote-release'] });
  assert.equal(out.action, 'promote');
  assert.equal(out.tag, 'v1.3.0');
});
