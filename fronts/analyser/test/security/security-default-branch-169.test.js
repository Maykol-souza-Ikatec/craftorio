// #169 acceptance, written before the code: the Security tab's tools read the project's default branch as its
// remote has it. Run, Run all and "Update the stale ones" (all security:run, with or without toolIds) bring the
// default branch up to origin first (domains/project/default-branch-update.js updateDefaultBranch, the rules of
// #137); when it cannot fast-forward (uncommitted changes, another branch, diverged) the checkout is left exactly
// as it is and the run says why, naming the commit the tools read. A tool is stale when its commit is behind
// origin/<default branch>, not only behind the local HEAD. A Security run that ends with its PR merged updates main
// and runs that finding's tools again, with no question; a failed or simulated run starts none.
//
// Seam: the Security channels through makeService (CRAFTORIO_SIMULATION_ONLY: no tool is started, the recorded
// outputs of security-demo.js are read, as security-154.test.js does). The project's folder is a real clone behind
// a bare remote (behind-remote-137.js: `advance` is a PR merged upstream). gh is host.readPrJson. What each tool
// read is the store's tools[<id>].head (security-findings.js readState under <workspace>/security/).
//
// The contract assumed here (new in #169):
// - security:run's result adds `update`: what updateDefaultBranch answered, at least { ok, reason, commit, text }
//   (reason null | 'dirty' | 'other-branch' | 'diverged' | ...; commit: the commit the tools read; text names it,
//   its 7-character short sha at least).
// - security:tools' row of a tool that follows the commits adds `remoteCommitsSince`: the commits on
//   origin/<default branch> after the commit it read (the row's "N commits on the remote since then"); such a
//   row is `stale`. The test fetches the clone itself first (origin/main known), so the listing need not fetch.
// - the Security channel listens to ctx.events 'run:event' (as for #159's accepted risk): a `workflow.finished`
//   whose summary is a Security run (workflow 'security'), real (`mock` false), `success`, of the project, whose
//   PR merged (a `pr.merge` event with merged: true in its events.jsonl, or its PR read 'merged' through
//   host.readPrJson: this fixture gives both), updates main (updateDefaultBranch) and runs again the tools of the
//   findings in its inputs (`inputs.findings`: ids, as security-workflow.js acceptedRiskOf reads them), and only
//   those. Under CRAFTORIO_SIMULATION_ONLY that scan is the simulated one, like security:run's. It may wait a
//   quiet period (at most 4 s here).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const store = require('@craftorio/engine/domains/security/security-findings');
const { makeService } = require('@craftorio/engine/test/service/helpers');
const { behindRemote } = require('../helpers/behind-remote-137');

const REPO = 'https://github.com/acme/demo-app';
const PR_URL = (n) => `${REPO}/pull/${n}`;
const QUIET_MS = 6000; // longer than the 4 s quiet period of the contract

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await pause(100);
  }
  return check();
}

async function setup(t) {
  const prStates = new Map(); // PR url → what gh answers
  // `gh pr view <n> --repo github.com/acme/demo-app --json ...`
  const readPrJson = async (cmd, args) => {
    const number = args[0] === 'pr' && args[1] === 'view' ? args[2] : null;
    return prStates.get(PR_URL(number)) || { state: 'OPEN', isDraft: false, mergeable: 'UNKNOWN', statusCheckRollup: [] };
  };
  const { service, api } = makeService(t, { repoVisibility: async () => 'private', readPrJson });
  const ws = service.workspace();
  const repo = behindRemote(t);
  // untracked (never "uncommitted changes" for the update, which reads tracked files only): npm-audit and osv apply
  fs.writeFileSync(path.join(repo.folder, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(repo.folder, 'package.json'), '{"name":"demo-app"}\n');
  const p = await api['projects:create']({ name: 'sec169', folder: repo.folder, repo: REPO });
  const projectId = p.id;
  const call = (channel, more = {}) => api[channel]({ projectId, ...more });
  const saved = (toolId) => store.readState(path.join(ws.root, 'security'), projectId).tools[toolId] || {};
  const headOf = (toolId) => saved(toolId).head || null;
  const lastRunOf = (toolId) => saved(toolId).lastRun || null;
  let seq = 0;
  // a Security run that ended: written as the engine leaves it, then its workflow.finished pushed
  function endRun({ findingIds, status = 'success', mock = false, merged = true, mergeCommit = null, pr = true }) {
    const runId = `20261129-1200${String(++seq).padStart(2, '0')}-sec169r${seq}`;
    const dir = path.join(ws.runs, runId);
    fs.mkdirSync(dir, { recursive: true });
    const prNumber = 160 + seq;
    const at = new Date().toISOString();
    const started = new Date(Date.now() - 60000).toISOString();
    if (merged) prStates.set(PR_URL(prNumber), { state: 'MERGED', mergeCommit: mergeCommit ? { oid: mergeCommit } : null });
    const inputs = { kind: 'dependency', findings: findingIds, repo_path: repo.folder };
    const summary = {
      run_id: runId, workflow: 'security', project_id: projectId, status, mock, issues: [], inputs, outputs: {},
      started_at: started, finished_at: at, sessions: [],
    };
    const evs = [
      { type: 'workflow.started', ts: started, run_id: runId, workflow: 'security', file: 'security.yaml', project_id: projectId, inputs, mock, run_dir: dir },
      ...(pr ? [{ type: 'step.finished', ts: at, run_id: runId, step_id: 'open_pr', status: 'success', output: { pr_url: PR_URL(prNumber), pr_number: prNumber } }] : []),
      ...(merged && pr ? [{ type: 'pr.merge', ts: at, run_id: runId, merged: true, pr_url: PR_URL(prNumber) }] : []),
      { type: 'workflow.finished', ts: at, run_id: runId, status, summary },
    ];
    fs.writeFileSync(path.join(dir, 'events.jsonl'), evs.map((e) => JSON.stringify(e)).join('\n') + '\n');
    fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary));
    service.events.emit('run:event', { type: 'workflow.finished', run_id: runId, status, summary });
    return runId;
  }
  return { service, api, ws, repo, projectId, call, headOf, lastRunOf, endRun };
}

const okIds = (out) => out.ran.filter((r) => r.status === 'ok').map((r) => r.id);
const rowOf = (out, id) => out.tools.find((r) => r.id === id);
const short = (sha) => String(sha).slice(0, 7);

test('#169 Run all on a clone behind its remote fast-forwards main and every tool reads the remote\'s commit', async (t) => {
  const w = await setup(t);
  const merged = w.repo.advance();
  const out = await w.call('security:run');
  assert.equal(w.repo.sha('main'), merged, 'main was fast-forwarded before the tools ran');
  const ids = okIds(out);
  // #155: the clone has JavaScript code, so Semgrep applies next to phase 1's four tools
  assert.deepEqual([...ids].sort(), ['gitleaks', 'npm-audit', 'osv-scanner', 'platform-alerts', 'semgrep'], `the five tools ran: ${JSON.stringify(out.ran)}`);
  for (const id of ids) assert.equal(w.headOf(id), merged, `${id} read origin/main's commit`);
  assert.equal(out.update?.ok, true, `security:run says what the update did: ${JSON.stringify(out.update)}`);
  assert.equal(out.update?.reason, null);
  assert.equal(out.update?.commit, merged);
});

test('#169 a tool\'s own Run (and Update the stale ones) brings main up to its remote first too', async (t) => {
  const w = await setup(t);
  await w.call('security:run');
  const before = w.headOf('npm-audit');
  const merged = w.repo.advance();
  const out = await w.call('security:run', { toolIds: ['gitleaks'] });
  assert.deepEqual(okIds(out), ['gitleaks']);
  assert.equal(w.repo.sha('main'), merged);
  assert.equal(w.headOf('gitleaks'), merged, 'the tool read the remote\'s commit');
  assert.equal(w.headOf('npm-audit'), before, 'a tool not asked keeps what it read');
  assert.equal(out.update?.commit, merged);
});

test('#169 a dirty clone is left as it is, with the reason, and the tools read its own commit', async (t) => {
  const w = await setup(t);
  w.repo.advance();
  w.repo.write('src/util.js', 'module.exports = "wip";\n');
  const out = await w.call('security:run');
  assert.equal(w.repo.sha('main'), w.repo.start, 'main did not move');
  assert.equal(fs.readFileSync(path.join(w.repo.folder, 'src', 'util.js'), 'utf8'), 'module.exports = "wip";\n', 'the change is kept');
  assert.equal(okIds(out).length, 5, `the tools still ran (Semgrep too, #155): ${JSON.stringify(out.ran)}`);
  assert.equal(w.headOf('gitleaks'), w.repo.start, 'on the local commit');
  assert.equal(out.update?.ok, false, `the run says main was not updated: ${JSON.stringify(out.update)}`);
  assert.equal(out.update?.reason, 'dirty');
  assert.equal(out.update?.commit, w.repo.start, 'it names the commit the tools read');
  assert.equal(String(out.update?.text || '').includes(short(w.repo.start)), true, `the text names the commit: ${out.update?.text}`);
});

test('#169 another branch checked out: left on it, with the reason, the tools read its commit', async (t) => {
  const w = await setup(t);
  w.repo.advance();
  w.repo.local('checkout', '-q', '-b', 'feature');
  const out = await w.call('security:run');
  assert.equal(w.repo.local('rev-parse', '--abbrev-ref', 'HEAD'), 'feature', 'the checkout stays on its branch');
  assert.equal(w.repo.sha('main'), w.repo.start);
  assert.equal(w.headOf('gitleaks'), w.repo.start);
  assert.equal(out.update?.reason, 'other-branch', `the reason: ${JSON.stringify(out.update)}`);
  assert.equal(out.update?.commit, w.repo.start);
});

test('#169 a main diverged from its remote is left as it is, with the reason, the tools read the local commit', async (t) => {
  const w = await setup(t);
  w.repo.write('src/local.js', 'module.exports = "local";\n');
  const local = w.repo.commit('local only');
  w.repo.advance();
  const out = await w.call('security:run');
  assert.equal(w.repo.sha('main'), local, 'main was not reset or merged');
  assert.equal(w.headOf('gitleaks'), local);
  assert.equal(out.update?.reason, 'diverged', `the reason: ${JSON.stringify(out.update)}`);
  assert.equal(out.update?.commit, local);
  assert.equal(String(out.update?.text || '').includes(short(local)), true, `the text names the commit: ${out.update?.text}`);
});

test('#169 stale counts the remote\'s commits: a tool behind origin/main is stale with N commits on the remote', async (t) => {
  const w = await setup(t);
  await w.call('security:run');
  let tools = await w.call('security:tools');
  assert.equal(rowOf(tools, 'gitleaks').state, 'ok', 'up to date right after the run');
  w.repo.advance();
  w.repo.advance();
  w.repo.local('fetch', '-q', 'origin'); // origin/main known here, the local main not moved
  assert.equal(w.repo.sha('main'), w.repo.start);
  tools = await w.call('security:tools');
  const row = rowOf(tools, 'gitleaks');
  assert.equal(row.state, 'stale', `behind origin/main is stale: ${JSON.stringify(row)}`);
  assert.equal(row.remoteCommitsSince, 2, 'two commits on the remote since then');
  assert.equal(rowOf(tools, 'npm-audit').state, 'stale');
  assert.equal(rowOf(tools, 'platform-alerts').state, 'ok', 'the alerts do not follow the commits');
});

// a finding found by fewer tools than ran (cookie is OSV-Scanner's alone in the recorded outputs)
async function scanned(w) {
  const out = await w.call('security:run');
  const ran = okIds(out);
  const list = (await w.call('security:findings')).findings;
  const target = list.find((f) => f.kind === 'dependency' && f.tools.length < ran.length);
  assert.ok(target, 'a finding not found by every tool');
  const others = ran.filter((id) => !target.tools.includes(id));
  const before = Object.fromEntries(ran.map((id) => [id, w.lastRunOf(id)]));
  return { ran, target, others, before };
}

test('#169 a merged Security run updates main and runs that finding\'s tools again: one scan, no other tool', async (t) => {
  const w = await setup(t);
  const { target, others, before } = await scanned(w);
  await pause(20); // a new run stamp
  const merged = w.repo.advance();
  w.endRun({ findingIds: [target.id], mergeCommit: merged });
  const [tool] = target.tools;
  assert.equal(await until(() => w.headOf(tool) === merged), true, `${tool} ran again on the merged commit`);
  const after = w.lastRunOf(tool);
  await pause(QUIET_MS);
  assert.equal(w.repo.sha('main'), merged, 'main was fast-forwarded first');
  for (const id of target.tools) {
    assert.equal(w.headOf(id), merged, `${id} read the merged commit`);
    assert.notEqual(w.lastRunOf(id), before[id], `${id} ran again`);
  }
  assert.equal(w.lastRunOf(tool), after, 'one scan, not two');
  for (const id of others) assert.equal(w.lastRunOf(id), before[id], `${id} did not find it: not run again`);
});

test('#169 a failed or simulated Security run starts no scan; a real merged one then does', async (t) => {
  const w = await setup(t);
  const { ran, target, before } = await scanned(w);
  await pause(20);
  const merged = w.repo.advance();
  w.endRun({ findingIds: [target.id], status: 'failed', merged: false });
  w.endRun({ findingIds: [target.id], status: 'success', mock: true, merged: true, mergeCommit: merged });
  await pause(QUIET_MS);
  for (const id of ran) assert.equal(w.lastRunOf(id), before[id], `${id}: no scan after a failed or simulated run`);
  // the same project, a real merged run now: the listener is there
  w.endRun({ findingIds: [target.id], mergeCommit: merged });
  const [tool] = target.tools;
  assert.equal(await until(() => w.headOf(tool) === merged), true, 'a real merged run starts the scan');
});

test('#169 a successful Security run with no PR (accepted risk, Local mode) or a PR still open starts no scan', async (t) => {
  const w = await setup(t);
  const { ran, target, before } = await scanned(w);
  await pause(20);
  const merged = w.repo.advance();
  w.endRun({ findingIds: [target.id], merged: false, pr: false });
  w.endRun({ findingIds: [target.id], merged: false });
  await pause(QUIET_MS);
  assert.equal(w.repo.sha('main'), w.repo.start, 'main was not moved');
  for (const id of ran) assert.equal(w.lastRunOf(id), before[id], `${id}: no scan without a merged PR`);
  w.endRun({ findingIds: [target.id], mergeCommit: merged });
  const [tool] = target.tools;
  assert.equal(await until(() => w.headOf(tool) === merged), true, 'a merged run then does');
});

test('#169 security:run on a folder without git answers update null and the tools still run', async (t) => {
  const os = require('os');
  const { api } = makeService(t, { repoVisibility: async () => 'private' });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sec169-nogit-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, 'package-lock.json'), '{"lockfileVersion":3,"packages":{}}\n');
  fs.writeFileSync(path.join(folder, 'package.json'), '{"name":"nogit"}\n');
  const p = await api['projects:create']({ name: 'sec169-nogit', folder });
  const out = await api['security:run']({ projectId: p.id });
  assert.equal(out.update === null, true, `no update for a folder without git: ${JSON.stringify(out.update)}`);
  assert.equal(okIds(out).includes('npm-audit'), true, `the tools still ran: ${JSON.stringify(out.ran)}`);
});
