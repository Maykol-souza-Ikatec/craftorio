// #500 a release starts from the project's default branch (the one the project page and new runs use,
// project-run-defaults.js defaultBranch), never from the base of whatever local run merged last: a refactor that
// merges into refactor/modules must not make the release check and ship that branch. releases:start takes an
// optional `base` for a project that really releases from another branch.
// packages/engine/service/areas/releases.js releaseInputs; a real clone with a bare origin (test/worktree-helpers.js),
// simulated release runs only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { commit, fixture, git } = require('../worktree-helpers');
const { makeService, until } = require('./helpers');

const RELEASE_FIXTURE = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: release
inputs:
  task: { type: string, default: "" }
  version: { type: string, default: "" }
  base_branch: { type: string, default: "" }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: check
    agent: a
    prompt: "check {{ inputs.version }} on {{ inputs.base_branch }}"
`;

const MERGED_RUN = '20261209-020000-aaaaaaaa';

// An ended local run of the project that merged into refactor/modules (as the refactor of epic #172 left it).
function mergedRun(ws, projectId, sha) {
  const dir = path.join(ws.runs, MERGED_RUN);
  fs.mkdirSync(dir, { recursive: true });
  const [startedAt, finishedAt] = ['2026-12-09T02:00:00.000Z', '2026-12-09T02:30:00.000Z'];
  const summary = {
    run_id: MERGED_RUN, workflow: 'refactor', project_id: projectId, status: 'success', mock: false, started_at: startedAt, finished_at: finishedAt,
    inputs: { base_branch: 'refactor/modules' }, sessions: [], local_merge: { branch: 'refactor/180', base: 'refactor/modules', commit: sha },
  };
  const lines = [
    { ts: startedAt, run_id: MERGED_RUN, type: 'workflow.started', workflow: 'refactor', file: 'refactor.yaml', project_id: projectId, inputs: summary.inputs, mock: false, run_dir: dir },
    { ts: finishedAt, run_id: MERGED_RUN, type: 'workflow.finished', status: 'success', summary },
  ];
  fs.writeFileSync(path.join(dir, 'events.jsonl'), `${lines.map((e) => JSON.stringify(e)).join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary));
}

// A project whose default branch is main, with a later local run merged into refactor/modules; resolves with the
// inputs the simulated release run started with.
async function releaseBase(t, args = {}) {
  const f = fixture(t, 'canonical');
  if (!f) return t.skip('no canonical path spelling on this machine');
  git(f.repo, 'checkout', '-q', '-b', 'refactor/modules');
  commit(f.repo, 'modules.txt', 'm\n', 'refactor: modules');
  const sha = git(f.repo, 'rev-parse', 'HEAD');
  git(f.repo, 'checkout', '-q', 'main');
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'release.yaml'), RELEASE_FIXTURE);
  const p = await api['projects:create']({ name: 'Rel500', folder: f.repo });
  mergedRun(ws, p.id, sha);
  const events = [];
  const onEv = (ev) => events.push(ev);
  service.events.on('run:event', onEv);
  t.after(() => service.events.off('run:event', onEv));
  const { runId } = await api['releases:start']({ projectId: p.id, version: '1.11.0', simulated: true, ...args });
  await until(() => events.some((e) => e.run_id === runId && e.type === 'workflow.finished'));
  return events.find((e) => e.run_id === runId && e.type === 'workflow.started')?.inputs || {};
}

test('#500 a release starts from the default branch, not from the base of the latest local merge', async (t) => {
  const inputs = await releaseBase(t);
  assert.equal(inputs.base_branch, 'main');
});

test('#500 releases:start takes an explicit base for a project that releases from another branch', async (t) => {
  const inputs = await releaseBase(t, { base: 'release/1.x' });
  assert.equal(inputs.base_branch, 'release/1.x');
});
