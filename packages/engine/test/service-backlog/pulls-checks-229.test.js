// #229 a PR's checks on the PRs screen (service/channels/pulls.js, service/areas/pulls.js, domains/run/pull-detail.js
// readPullDetail): pulls:detail's checks with a failed check's log excerpt, pulls:rerunCheck (rerun the failed jobs, the
// checks read again) and pulls:fixRun ("Open a fix run" on a PR no run opened: a Fix run on the PR's branch with the
// failed check's log as its task, through the normal start). Acceptance tests, written before the code.
// Seams: the service on a scratch workspace (./helpers makeService; under the test runner every call is checked
// against the channel's schemas), the platform's CLI through the host's readPrJson / runPrCommand (the fake gh of
// ../run/pulls-gh-fake-229.js: Dependabot's PR 21 with a failed lint, a passed unit, a running e2e and a skipped docs
// check; it records every call). For pulls:fixRun the runs + pulls areas on a small ctx over the service's workspace
// (as pulls-review-228.test.js), the run boundary ctx.startWorkflowRun a stub that records its start options (as
// triggers-area-568.test.js / roadmap-start-test-702.test.js: concurrency, budgets and the run itself live behind it).
// The interface these tests assume (the developer implements it as named):
//   pulls:detail also answers checks: [{ name, bucket: pass | fail | pending | skipping, durationSec: number | null,
//     url }] (url: the check's link on the platform; durationSec null while it runs); a check with bucket fail also
//     carries log: string | null, the LAST lines of its failed log (at most ~40; the final error line kept, the early
//     lines of a long log dropped), null when the log cannot be read (the detail still answers, no error).
//   pulls:rerunCheck { projectId, url, name } → reruns the failed jobs of that check's workflow run (`gh run rerun
//     <run> --failed`, the run from the check's link …/actions/runs/<run>/job/<job>) and answers { ok: true, checks }
//     (the PR's checks read again) or { error } (an unknown check, a gh failure); never throws.
//   pulls:fixRun { projectId, url, name } → { runId } or { error }: ctx.startWorkflowRun({ file, inputs, projectId, … })
//     with the project's workflow for fixes (projects.workflowForKind(project, 'fix'): `<name>.yaml`), an input whose
//     name says branch set to the PR's head branch, inputs.task holding the check's name, its failed log excerpt and
//     the PR's url, a mode that is not `local` (Local merges and pushes by itself) and no auto-merge input. A check
//     that is not failed, or unknown, is refused ({ error }) and nothing starts; so is a fork's PR (isCrossRepository:
//     its branch is not in the repository) and a merged or closed one (its branch may be gone).
//   Two checks with one name (a matrix in two workflows): rerun and the fix run act on the failed ones only (each
//     failed one's workflow run rerun; one fix run holding every failed one's log).
//   The log comes through the runner, which keeps only the last 4000 characters (machine-actions.js prCommand): the
//     excerpt never shows the line that cut leaves half.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const { fakeGh, HEAD, jobUrl, LONG_LINT_LINES, PR_URL, REPO } = require('../run/pulls-gh-fake-229');

// review findings (#229): two checks with one name; a check's failed log of its own
const at = (hms) => `2026-11-20T${hms}Z`;
const TEST_PASS = { name: 'test', run: 7003, job: 8005, status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: at('09:00:00'), completedAt: at('09:01:00'), workflow: 'Node 20' };
const TEST_FAIL = {
  name: 'test', run: 7004, job: 8006, status: 'COMPLETED', conclusion: 'FAILURE', startedAt: at('09:00:00'), completedAt: at('09:01:30'), workflow: 'Node 22',
  lines: ['> npm test', 'AssertionError: expected 2 to equal 3 (node 22)', '##[error]Process completed with exit code 1.'],
};
const TEST_FAIL_2 = {
  name: 'test', run: 7005, job: 8007, status: 'COMPLETED', conclusion: 'FAILURE', startedAt: at('09:00:00'), completedAt: at('09:01:40'), workflow: 'Node 24',
  lines: ['> npm test', 'TypeError: fetch is not a function (node 24)', '##[error]Process completed with exit code 1.'],
};
const rerunsOf = (gh) => gh.writes().map((w) => w.sent).map((s) => (/\brun rerun\b\D*(\d+)|actions\/runs\/(\d+)\/rerun/.exec(s) || []).slice(1).find(Boolean) || s);

const settle = (p) => Promise.resolve().then(() => p).then((r) => r ?? {}, (e) => ({ thrown: String(e?.message || e) }));
const refusal = (r) => String(r.error ?? r.thrown ?? '');
const checksOf = (r) => (Array.isArray(r?.checks) ? r.checks : []);
const checkOf = (r, name) => checksOf(r).find((c) => c.name === name) || {};
const rows = (r) => Object.fromEntries(checksOf(r).map((c) => [c.name, [c.bucket, c.durationSec, c.url]]));

// the service with one project on github.com/acme/shop (and `patch` on its record), the fake gh behind the host's seams
async function setup(t, ghOpts = {}, patch = {}) {
  const gh = fakeGh(ghOpts);
  const { service, api } = makeService(t, { readPrJson: (cli, args) => gh.reader(cli, args), runPrCommand: (cli, args) => gh.runner(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pulls-checks-229-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO, ...patch });
  return { gh, service, api, projectId: p.id };
}
const call = (api, channel, params) => settle(api[channel]?.(params) ?? { missing: channel });

// the runs + pulls areas on a small ctx over the service's workspace, ctx.startWorkflowRun recording its options
function areasOn(ws, gh) {
  const ctx = { ws, events: new EventEmitter(), host: { readPrJson: (cli, args) => gh.reader(cli, args), runPrCommand: (cli, args) => gh.runner(cli, args) } };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/pulls')(ctx));
  const starts = [];
  ctx.startWorkflowRun = async (opts) => { starts.push(JSON.parse(JSON.stringify(opts))); return { runId: `run-fix-${starts.length}`, runDir: path.join(ws.runs, `run-fix-${starts.length}`) }; };
  const channels = require('../../service/channels/pulls')(ctx);
  const send = (channel, params) => {
    const entry = channels.find((c) => c.channel === channel);
    return entry ? settle(entry.fn(params)) : Promise.resolve({ missing: channel });
  };
  return { ctx, send, starts };
}
async function fixRunOn(t, name, patch = {}, ghOpts = {}) {
  const { gh, service, projectId } = await setup(t, ghOpts, patch);
  const { send, starts } = areasOn(service.workspace(), gh);
  const r = await send('pulls:fixRun', { projectId, url: PR_URL, name });
  return { r, starts, start: starts[0] || {}, gh };
}

// ---- the detail's checks (Checks tab) ------------------------------------------------------------------------

test('#229 pulls:detail lists the PR\'s checks with their bucket, duration in seconds and link on the platform', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: PR_URL });
  assert.deepEqual(rows(r), {
    lint: ['fail', 41, jobUrl(7001, 8001)],
    unit: ['pass', 190, jobUrl(7001, 8002)],
    e2e: ['pending', null, jobUrl(7002, 8003)],
    docs: ['skipping', 0, jobUrl(7002, 8004)],
  }, JSON.stringify(r.checks ?? r));
});

test('#229 a skipped check is told apart from a passed one (bucket skipping)', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: PR_URL });
  assert.equal(checkOf(r, 'docs').bucket, 'skipping', JSON.stringify(r.checks ?? r));
});

test('#229 a running check has no duration yet (durationSec null)', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: PR_URL });
  assert.deepEqual([checkOf(r, 'e2e').bucket, checkOf(r, 'e2e').durationSec], ['pending', null], JSON.stringify(r.checks ?? r));
});

// ---- a failed check's log excerpt -----------------------------------------------------------------------------

test('#229 a failed check carries the end of its failed log: the final error line is there', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: PR_URL });
  const log = String(checkOf(r, 'lint').log ?? '');
  assert.deepEqual([log.includes('Process completed with exit code 1.'), log.includes('no-unused-vars')], [true, true], JSON.stringify(checkOf(r, 'lint')));
});

test('#229 a long failed log is cut to its last lines: the first lines of the 300 are dropped', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:detail', { projectId, url: PR_URL });
  const log = String(checkOf(r, 'lint').log ?? '');
  const lines = log.split('\n').length;
  assert.deepEqual([log.length > 0, log.includes('lint output line 001'), log.includes('lint output line 100'), lines <= 50], [true, false, false, true], `${lines} lines`);
});

test('#229 a failed log that cannot be read leaves log null and the detail still answers its checks', async (t) => {
  const { api, projectId } = await setup(t, { logFails: 'HTTP 410: Gone (the logs of this run expired)' });
  const r = await call(api, 'pulls:detail', { projectId, url: PR_URL });
  const lint = checkOf(r, 'lint');
  assert.deepEqual([r.error ?? null, r.thrown ?? null, lint.bucket, lint.log, checksOf(r).length], [null, null, 'fail', null, 4], JSON.stringify(r.checks ?? r));
});

test('#229 a failed log the runner cut to its last 4000 characters never shows the line cut in the middle', async (t) => {
  const { api, projectId } = await setup(t, { longLines: true });
  const r = await call(api, 'pulls:detail', { projectId, url: PR_URL });
  const lines = String(checkOf(r, 'lint').log ?? '').split('\n').filter(Boolean);
  const whole = new Set(LONG_LINT_LINES);
  const cut = lines.filter((l) => !whole.has(l));
  assert.deepEqual([lines.length > 0, lines.includes('##[error]Process completed with exit code 1.'), cut], [true, true, []], JSON.stringify(lines.slice(0, 2)));
});

// ---- rerun ----------------------------------------------------------------------------------------------------

test('#229 pulls:rerunCheck reruns the failed jobs of the check\'s workflow run (gh run rerun 7001 --failed)', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: PR_URL, name: 'lint' });
  const sent = gh.writes().map((w) => w.sent);
  const rerun = sent.filter((s) => /\brun rerun\b.*\b7001\b.*--failed|\brun rerun\b.*--failed.*\b7001\b|actions\/runs\/7001\/rerun-failed-jobs/.test(s));
  assert.deepEqual([r.ok, sent.length, rerun.length], [true, 1, 1], JSON.stringify([r, sent]));
});

test('#229 pulls:rerunCheck answers the checks read again: the rerun check is now pending, the others unchanged', async (t) => {
  const { api, projectId } = await setup(t);
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: PR_URL, name: 'lint' });
  assert.deepEqual(
    [r.ok, checkOf(r, 'lint').bucket, checkOf(r, 'unit').bucket, checkOf(r, 'docs').bucket],
    [true, 'pending', 'pass', 'skipping'], JSON.stringify(r),
  );
});

test('#229 pulls:rerunCheck of a check the PR does not have answers an error and reruns nothing', async (t) => {
  const { gh, api, projectId } = await setup(t);
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: PR_URL, name: 'no such check' });
  assert.deepEqual([r.ok === true, refusal(r).length > 0, gh.writes().length], [false, true, 0], JSON.stringify(r));
});

test('#229 a rerun gh refuses answers { error } with gh\'s reason, never ok', async (t) => {
  const { api, projectId } = await setup(t, { rerunFails: 'HTTP 403: Must have admin rights to Repository.' });
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: PR_URL, name: 'lint' });
  assert.deepEqual([r.ok === true, r.thrown ?? null, /admin rights/i.test(String(r.error ?? ''))], [false, null, true], JSON.stringify(r));
});

test('#229 two checks with one name, one passed and one failed: pulls:rerunCheck reruns the failed one\'s workflow run only', async (t) => {
  const { gh, api, projectId } = await setup(t, { extraChecks: [TEST_PASS, TEST_FAIL] });
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: PR_URL, name: 'test' });
  assert.deepEqual([r.ok, rerunsOf(gh)], [true, ['7004']], JSON.stringify(r));
});

test('#229 two failed checks with one name in different workflow runs: pulls:rerunCheck reruns both runs', async (t) => {
  const { gh, api, projectId } = await setup(t, { extraChecks: [TEST_FAIL, TEST_FAIL_2] });
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: PR_URL, name: 'test' });
  assert.deepEqual([r.ok, rerunsOf(gh).sort()], [true, ['7004', '7005']], JSON.stringify(r));
});

test('#229 a partial rerun (the second workflow run refused by gh) answers gh\'s reason, never ok, and never throws', async (t) => {
  const { gh, api, projectId } = await setup(t, { extraChecks: [TEST_FAIL, TEST_FAIL_2], rerunFails: 'HTTP 403: Must have admin rights to Repository.', rerunFailsFor: 7005 });
  const r = await call(api, 'pulls:rerunCheck', { projectId, url: PR_URL, name: 'test' });
  assert.deepEqual(
    [r.ok === true, r.thrown ?? null, /admin rights/i.test(String(r.error ?? '')), rerunsOf(gh).includes('7005')],
    [false, null, true, true], JSON.stringify(r),
  );
});

// ---- Open a fix run -------------------------------------------------------------------------------------------

test('#229 pulls:fixRun on a fork\'s PR (its branch is not in the repository) is refused and starts nothing', async (t) => {
  const { r, starts } = await fixRunOn(t, 'lint', {}, { pull: { isCrossRepository: true, headRepositoryOwner: { login: 'someone' } } });
  assert.deepEqual([r.runId ?? null, refusal(r).length > 0, starts.length], [null, true, 0], JSON.stringify(r));
});

for (const state of ['MERGED', 'CLOSED']) {
  test(`#229 pulls:fixRun on a ${state.toLowerCase()} PR (its branch may be gone) is refused and starts nothing`, async (t) => {
    const { r, starts } = await fixRunOn(t, 'lint', {}, { pull: { state } });
    assert.deepEqual([r.runId ?? null, refusal(r).length > 0, starts.length], [null, true, 0], JSON.stringify(r));
  });
}

test('#229 two checks with one name, one passed and one failed: the fix run starts with the failed one\'s log', async (t) => {
  const { r, starts, start } = await fixRunOn(t, 'test', {}, { extraChecks: [TEST_PASS, TEST_FAIL] });
  const task = String(start.inputs?.task || '');
  assert.deepEqual([starts.length, task.includes('expected 2 to equal 3 (node 22)')], [1, true], JSON.stringify([r, task]));
});

test('#229 two failed checks with one name: one fix run whose task holds both failures', async (t) => {
  const { r, starts, start } = await fixRunOn(t, 'test', {}, { extraChecks: [TEST_FAIL, TEST_FAIL_2] });
  const task = String(start.inputs?.task || '');
  assert.deepEqual(
    [starts.length, task.includes('expected 2 to equal 3 (node 22)'), task.includes('fetch is not a function (node 24)')],
    [1, true, true], JSON.stringify([r, task]),
  );
});

test('#229 pulls:fixRun starts one run and answers its runId', async (t) => {
  const { r, starts } = await fixRunOn(t, 'lint');
  assert.deepEqual([r.runId, starts.length], ['run-fix-1', 1], JSON.stringify(r));
});

test('#229 pulls:fixRun starts the project\'s workflow for fixes (fix.yaml by default) in the project', async (t) => {
  const { r, start } = await fixRunOn(t, 'lint');
  assert.deepEqual([path.basename(String(start.file || '')), typeof start.projectId], ['fix.yaml', 'string'], JSON.stringify([r, start]));
});

test('#229 pulls:fixRun follows the project\'s own workflow for fixes (workflowKinds.fix)', async (t) => {
  const { r, start } = await fixRunOn(t, 'lint', { workflowKinds: { fix: { name: 'refactor', inputs: {} } } });
  assert.equal(path.basename(String(start.file || '')), 'refactor.yaml', JSON.stringify([r, start]));
});

test('#229 the fix run works on the PR\'s head branch', async (t) => {
  const { r, start } = await fixRunOn(t, 'lint');
  const onHead = Object.entries(start.inputs || {}).filter(([k, v]) => /branch/i.test(k) && v === HEAD).map(([k]) => k);
  assert.equal(onHead.length > 0, true, JSON.stringify([r, start.inputs]));
});

test('#229 the fix run\'s task holds the check\'s name, its failed log\'s last error line and the PR\'s url', async (t) => {
  const { r, start } = await fixRunOn(t, 'lint');
  const task = String(start.inputs?.task || '');
  assert.deepEqual(
    [task.includes('lint'), task.includes('Process completed with exit code 1.'), task.includes('no-unused-vars'), task.includes(PR_URL)],
    [true, true, true, true], JSON.stringify([r, task]),
  );
});

test('#229 the fix run never merges by itself: not the Local mode, no auto-merge input', async (t) => {
  const { r, start } = await fixRunOn(t, 'lint');
  const inputs = start.inputs || {};
  const autoMerge = Object.entries(inputs).filter(([k, v]) => /auto_?merge/i.test(k) && v && v !== 'false').map(([k]) => k);
  assert.deepEqual([inputs.mode === undefined, inputs.mode === 'local', autoMerge], [false, false, []], JSON.stringify([r, inputs]));
});

test('#229 pulls:fixRun on a check that did not fail is refused and starts nothing', async (t) => {
  const { r, starts } = await fixRunOn(t, 'unit');
  assert.deepEqual([r.runId ?? null, refusal(r).length > 0, starts.length], [null, true, 0], JSON.stringify(r));
});

test('#229 pulls:fixRun on a check the PR does not have is refused and starts nothing', async (t) => {
  const { r, starts } = await fixRunOn(t, 'no such check');
  assert.deepEqual([r.runId ?? null, refusal(r).length > 0, starts.length], [null, true, 0], JSON.stringify(r));
});
