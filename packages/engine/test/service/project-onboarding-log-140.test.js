// #140 (review round 1): the onboarding's analysis log module (service/project-onboarding-log.js) through its exports:
// costText (an end line's cost: "free" for a simulated turn, a $0 turn and the jobs without a model; "$0.42"; "cost not
// known" for a paid turn whose result gave no cost), the clone's commands held until the clone's start line (a new
// project's clone runs `git clone` before its onboarding state exists; a Retry's commands come after the new start
// line), each Oracle tool line led by its phase's name (the profile's and the map's turns run side by side), and every
// line masked (redact-baseline.js). The log is read from its file (logPathOf), as the wizard's terminal reads it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { costText, createOnboardingLog } = require('../../service/project-onboarding-log');

// made up token shapes, built so no scanner reads a literal token in this file
const TOKEN = `ghp_${'Zq7'.repeat(12)}`;

function logOf(t) {
  const projectsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onboarding-log-140-'));
  t.after(() => fs.rmSync(projectsDir, { recursive: true, force: true }));
  const jobs = {};
  const log = createOnboardingLog({
    projectsDir,
    jobOf: (id, name) => jobs[name],
    change: (id, patch, jobPatch) => Object.assign(jobs, jobPatch),
  });
  // the log's lines without their [ISO time] prefix
  const lines = (id) => {
    const file = log.logPathOf(id);
    if (!fs.existsSync(file)) return [];
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => l.replace(/^\[[^\]]+\]\s?/, ''));
  };
  return { log, lines, jobs, projectsDir };
}

// ---- costText --------------------------------------------------------------------------------------------

test('#140 costText: "free" for a simulated turn, a $0 turn, the clone and the facts', () => {
  assert.equal(costText({ simulated: true }, 'profile'), 'free');
  assert.equal(costText({ costUsd: 0 }, 'projectMap'), 'free');
  assert.equal(costText({}, 'clone'), 'free');
  assert.equal(costText({}, 'facts'), 'free');
});

test('#140 costText: a paid turn says what it cost, in dollars with two decimals', () => {
  assert.equal(costText({ costUsd: 0.42 }, 'profile'), '$0.42');
  assert.equal(costText({ costUsd: 0.7384 }, 'projectMap'), '$0.74');
});

test('#140 costText: a paid turn whose result gave no cost says "cost not known", never "free"', () => {
  assert.equal(costText({}, 'profile'), 'cost not known');
  assert.equal(costText({ costUsd: null }, 'projectMap'), 'cost not known');
});

// ---- the clone's commands --------------------------------------------------------------------------------

test('#140 a clone command run before the clone started is written after the clone\'s start line', (t) => {
  const { log, lines } = logOf(t);
  log.cloneStep('p1', '$ git clone https://github.com/o/r.git /ws/repos/o-r');
  assert.deepEqual(lines('p1'), [], 'nothing written before the start line');
  log.cloneStarted('p1');
  const got = lines('p1');
  assert.equal(got.length, 2, got.join('\n'));
  assert.match(got[0], /Clone started/);
  assert.equal(got[1], '$ git clone https://github.com/o/r.git /ws/repos/o-r');
});

test('#140 a clone command run after the clone started is written at once, after the start line', (t) => {
  const { log, lines } = logOf(t);
  log.cloneStarted('p1');
  log.cloneStep('p1', 'Copying the files of /src/notes into a new repository at /ws/repos/notes (one first commit, no git clone)');
  const got = lines('p1');
  assert.match(got[0], /Clone started/);
  assert.match(got[1], /^Copying the files of \/src\/notes/);
});

test('#140 on a Retry the clone\'s commands come after the new start line, not under the failed attempt', (t) => {
  const { log, lines } = logOf(t);
  log.cloneStarted('p1');
  log.cloneStep('p1', '$ git clone https://github.com/o/r.git /ws/repos/o-r');
  log.endJob('p1', 'clone', { status: 'failed', error: 'exit 128' });
  log.holdClone('p1');
  log.cloneStep('p1', '$ git clone https://github.com/o/r.git /ws/repos/o-r');
  const beforeStart = lines('p1').length;
  log.cloneStarted('p1');
  const got = lines('p1');
  assert.equal(got.length, beforeStart + 2, got.join('\n'));
  assert.match(got[got.length - 2], /Clone started/);
  assert.equal(got[got.length - 1], '$ git clone https://github.com/o/r.git /ws/repos/o-r');
});

test('#140 a clone command with a token in its URL is masked in the log', (t) => {
  const { log, lines } = logOf(t);
  log.cloneStarted('p1');
  log.cloneStep('p1', `$ git clone https://x-access-token:${TOKEN}@github.com/o/r.git /ws/repos/o-r`);
  const text = lines('p1').join('\n');
  assert.equal(text.includes(TOKEN), false, text);
  assert.match(text, /git clone/);
});

// ---- the Oracle's tool lines -----------------------------------------------------------------------------

test('#140 each Oracle tool line starts with its phase\'s name and names the tool in words', (t) => {
  const { log, lines } = logOf(t);
  log.toolLine('p1', 'profile')({ kind: 'tool_call', name: 'mcp__orchestrator__list_runs', input: {} });
  log.toolLine('p1', 'projectMap')({ kind: 'tool_call', name: 'Read', input: { file_path: 'src/core/c1.js' } });
  log.toolLine('p1', 'projectMap')({ kind: 'text', text: 'not a tool' });
  const got = lines('p1').map((l) => l.trim());
  assert.equal(got.length, 2, got.join('\n'));
  assert.match(got[0], /^· Ways of working: /);
  assert.match(got[1], /^· City and architecture: /);
  assert.match(got[1], /src\/core\/c1\.js/);
  assert.equal(got.join('\n').includes('mcp__'), false, got.join('\n'));
});

// ---- the end lines ---------------------------------------------------------------------------------------

test('#140 a phase\'s end line has its time and cost; a failed one says failed and why, masked', (t) => {
  const { log, lines, jobs } = logOf(t);
  jobs.profile = { status: 'running', startedAt: new Date(Date.now() - 1500).toISOString() };
  log.endJob('p1', 'profile', { status: 'done', costUsd: 0.42 });
  jobs.projectMap = { status: 'running', startedAt: new Date().toISOString() };
  log.endJob('p1', 'projectMap', { status: 'failed', error: `The Oracle turn failed: Bearer ${TOKEN}` });
  const [done, failed] = lines('p1');
  assert.match(done, /Ways of working/);
  assert.match(done, /\d+(\.\d+)?s|\d+ms/);
  assert.match(done, /\$0\.42/);
  assert.match(failed, /City and architecture failed/);
  assert.match(failed, /The Oracle turn failed/);
  assert.equal(failed.includes(TOKEN), false, failed);
  assert.equal(Number.isFinite(jobs.profile.durationMs) && jobs.profile.durationMs >= 1000, true, 'the job gains its durationMs');
});
