// #140: the onboarding analysis writes one log the wizard's step 3 follows in a read-only terminal: the clone's and
// the facts' commands, the Oracle turns' tool calls and files read (labelled in words, never a raw tool id), and each
// phase's start and end with its time and cost; with no secret in it. Acceptance tests, written before the code.
//
// Seam (as project-onboarding-costs-74.test.js): the onboarding area (packages/engine/service/areas/
// project-onboarding.js) with the real workflow-interview area in its ctx, real git on a local repository; the model
// is mocked at its boundary, ctx.oracleService().oneTurn, which routes by prompt (the seed's, the Oracle's report,
// else the cartographer's plan) and, when the caller gives it `onItem`, streams the turn's tool calls through it as a
// real turn does (packages/engine/domains/chat/chat-progress.js items: { kind: 'tool_call', name, input }).
// No real model is called: CRAFTORIO_SIMULATION_ONLY is set to 0 per test only so the fake oneTurn is asked.
//
// Contract (what the developer implements):
// - the onboarding's state (onboardingStatus / onboarding:changed) has logPath: the absolute path of the analysis log,
//   a file in the workspace (with the project's onboarding data), never inside the clone (ws.repos) nor the source;
// - the log is plain text, one event per line (a terminal's lines). A phase is named by its id or its English label:
//   clone ("Clone"), facts ("Facts"), profile ("Ways of working"), projectMap ("City and architecture" / "project
//   map"). Each phase has a start line, then an end line naming it with its time (as "<n>ms", "<n>s", "<n.n>s" or
//   m:ss) and its cost ("free" or "$0.42"); a failed phase's end line says it failed and why;
// - the Oracle turns' tool calls are written with live-turn.js's labels (stepLabel: "Reading src/core/c1.js",
//   "Reading the app's data (list runs)"), never a raw `mcp__…` id;
// - every line is redacted as the runs' recordings are (redact-baseline.js: ghp_…, sk-…, Bearer …): no secret that
//   reaches the analysis (a commit message the facts read, a tool call's command, an error) is written;
// - the analysis only reads: the clone's `git status` stays clean.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { EventEmitter } = require('events');
// Windows runners set core.autocrlf=true globally: every git this test's process starts (the code under test's and
// the checks') reads the files the same way, or a clean checkout shows as modified
Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'false' });


// the machine slot the paid jobs take: a folder of this file, never the machine's
process.env.CRAFTORIO_LOCKS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'log140-locks-'));
test.after(() => fs.rmSync(process.env.CRAFTORIO_LOCKS_DIR, { recursive: true, force: true }));

const PROFILE_COST = 0.4159;
const PLAN_COST = 0.3;
const REPORT_COST = 0.5;
// secrets of shapes redact-baseline.js knows, each reaching the analysis through a boundary
const COMMIT_TOKEN = 'ghp_C0mmitT0kenAbCdEfGhIjKlMnOpQr1234';
const TOOL_TOKEN = 'ghp_T00lCallT0kenAbCdEfGhIjKlMnOp5678';
const ERROR_KEY = 'sk-ant-api03-ErrOrKeyAbCdEfGhIjKlMnOpQr';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  return dir;
}

function simulation(t, value) {
  const before = process.env.CRAFTORIO_SIMULATION_ONLY;
  process.env.CRAFTORIO_SIMULATION_ONLY = value;
  t.after(() => { if (before === undefined) delete process.env.CRAFTORIO_SIMULATION_ONLY; else process.env.CRAFTORIO_SIMULATION_ONLY = before; });
}

// one commit whose message carries a token (the facts read the history); no tag: git leaves the release style open
const FILES = ['README.md', 'package.json', 'src/api/a1.js', 'src/api/a2.js', 'src/api/a3.js', 'src/core/c1.js', 'src/core/c2.js', 'src/core/c3.js', 'docs/d1.md', 'docs/d2.md', 'docs/d3.md'];
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
function repoWith(t) {
  const dir = tmp(t, 'log140-src-');
  git(dir, 'init', '-q');
  for (const rel of FILES) {
    const file = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, rel.endsWith('.json') ? '{ "name": "logs", "scripts": { "test": "npm run unit" } }\n' : `// ${rel}\n`);
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '--no-verify', '-m', `first, deploy with GITHUB_TOKEN ${COMMIT_TOKEN}`);
  return dir;
}

const PLAN = {
  version: 1,
  project: 'logs',
  summary: 'A small fixture city.',
  ignore: [],
  zones: [{ id: 'core', name: 'Core', kind: 'industrial', purpose: 'The code.' }, { id: 'books', name: 'Books', kind: 'library', purpose: 'The docs.' }],
  districts: [
    { id: 'api', name: 'API Gate', zone: 'core', purpose: 'The HTTP API.', include: ['/src/api/**'], exclude: [] },
    { id: 'engine', name: 'Engine Works', zone: 'core', purpose: 'The core.', include: ['/src/core/**'], exclude: [] },
    { id: 'manual', name: 'Manual Hall', zone: 'books', purpose: 'The docs.', include: ['/docs/**', '/README.md', '/package.json'], exclude: [] },
  ],
  landmarks: [{ path: 'src/core/c1.js', label: 'The engine' }],
  ports: [],
  evidence: ['package.json'],
};
const REPORT = { summary: 'The fixture city is small and tidy.', areas: [{ area: 'src', verdict: 'Fine.' }], findings: [] };
const SEED_ANSWER = { html: '<h1>Ways of working</h1>', model: { profile: { release: 'milestone' }, evidence: {} }, report: '- release' };

const fence = (x) => `\`\`\`json\n${JSON.stringify(x, null, 2)}\n\`\`\``;

// the Oracle's turns, faked at oneTurn; each turn streams its tool calls through onItem when it is given one.
// failReport: the report's turn throws an error that carries a key
function fakeOracle({ failReport = false } = {}) {
  const turns = [];
  const stream = async (onItem) => {
    if (typeof onItem !== 'function') return;
    const items = [
      { kind: 'tool_call', id: 't1', name: 'mcp__orchestrator__list_runs', input: {} },
      { kind: 'tool_result', id: 't1', is_error: false, output: 'no runs' },
      { kind: 'tool_call', id: 't2', name: 'Read', input: { file_path: 'src/core/c1.js' } },
      { kind: 'tool_result', id: 't2', is_error: false, output: '// src/core/c1.js' },
      { kind: 'tool_call', id: 't3', name: 'Bash', input: { command: `echo ${TOOL_TOKEN}` } },
      { kind: 'tool_result', id: 't3', is_error: false, output: TOOL_TOKEN },
    ];
    for (const it of items) await onItem(it);
  };
  const answer = async (kind, body, costUsd, onItem) => {
    turns.push(kind);
    await stream(onItem);
    return { text: fence(body), costUsd, tokens: { input: 10, output: 10 } };
  };
  const oracle = {
    budgetRefusal: () => null,
    oneTurn: async ({ prompt, onItem }) => {
      const text = String(prompt);
      if (text.includes('analysis seed "ways-of-working"')) return answer('profile', SEED_ANSWER, PROFILE_COST, onItem);
      if (text.includes('Architecture analysis of the project')) {
        if (failReport) {
          turns.push('report');
          await stream(onItem);
          throw new Error(`Authentication failed: invalid x-api-key ${ERROR_KEY}`);
        }
        return answer('report', REPORT, REPORT_COST, onItem);
      }
      return answer('plan', { city_plan: PLAN }, PLAN_COST, onItem);
    },
  };
  return { turns, oracle };
}

function workspaceOf(t) {
  const { setupWorkspace } = require('../../domains/workspace/workspace');
  const seeds = require('../../domains/seed/seeds');
  const ws = setupWorkspace(tmp(t, 'log140-ws-'), { persist: false });
  seeds.seedSeeds(seeds.BUNDLED_SEEDS_DIR, ws.seeds);
  return ws;
}

function appOn(ws, oracle) {
  const ctx = { ws, events: new EventEmitter(), host: { appVersion: '9.9.9', isPackaged: false }, oracleService: () => oracle, notify: () => {} };
  Object.assign(ctx, require('../../service/areas/workflow-interview')(ctx));
  Object.assign(ctx, require('../../service/areas/project-onboarding')(ctx));
  return ctx;
}

async function until(status, pred, what, tries = 600) {
  let last;
  for (let i = 0; i < tries; i++) {
    last = await status();
    if (pred(last)) return last;
    await pause(50);
  }
  assert.fail(`${what}: still ${JSON.stringify(last)}`);
}

const ENDED = ['done', 'failed', 'skipped'];

// imported, the free part ended, Analyze, the analysis ended → { ws, app, projectId, end, source }
async function analysis(t, { failReport = false } = {}) {
  simulation(t, '0');
  const { turns, oracle } = fakeOracle({ failReport });
  const ws = workspaceOf(t);
  const app = appOn(ws, oracle);
  const source = repoWith(t);
  const { projectId } = await app.onboardingStart({ name: 'Logs', repo: source });
  const status = () => app.onboardingStatus({ projectId });
  await until(status, (s) => s.status === 'ready' && s.jobs.facts.status === 'done' && s.jobs.profile.status !== 'running', 'the free part ends');
  await app.onboardingAnalyze({ projectId });
  const end = await until(status, (s) => s.status === 'analyzed' && ['profile', 'projectMap'].every((j) => ENDED.includes(s.jobs[j].status)), 'the analysis ends');
  // the log may be flushed just after the last change
  await pause(200);
  return { ws, app, projectId, end, source, turns };
}

const inside = (dir, file) => {
  const rel = path.relative(path.resolve(dir), path.resolve(file));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};

// the log's path from the state, asserted to exist → its text
function logOf(state) {
  assert.equal(typeof state.logPath, 'string', `the state has logPath: ${JSON.stringify(Object.keys(state))}`);
  assert.equal(path.isAbsolute(state.logPath), true, `logPath is absolute: ${state.logPath}`);
  assert.equal(fs.existsSync(state.logPath), true, `the log exists: ${state.logPath}`);
  return fs.readFileSync(state.logPath, 'utf8');
}

const PHASES = {
  clone: /\bclon(e|ing)\b/i,
  facts: /\bfacts\b/i,
  profile: /\bprofile\b|ways of working/i,
  projectMap: /project ?map|city and architecture/i,
};
const COST = /\bfree\b|\$\s?\d+(\.\d+)?/i;
// a time, once a leading timestamp (ISO or hh:mm:ss) is set aside
const stripStamp = (line) => line.replace(/^\s*\[?\d{4}-\d{2}-\d{2}[T ][\d:.]+Z?\]?\s*/, '').replace(/^\s*\[?\d{1,2}:\d{2}:\d{2}(\.\d+)?\]?\s*/, '');
const DURATION = /\b\d+(\.\d+)?\s?(ms|s)\b|\b\d+:\d{2}\b/;

const linesOf = (log) => log.split(/\r?\n/).filter((l) => l.trim());
// a phase's end line: the last line naming the phase with a cost or a failure
function endLine(lines, id) {
  const at = lines.map((l, i) => (PHASES[id].test(l) && (COST.test(stripStamp(l)) || /fail/i.test(l)) ? i : -1)).filter((i) => i >= 0).pop();
  return at === undefined ? { at: -1, line: '' } : { at, line: lines[at] };
}
const firstLine = (lines, id) => lines.findIndex((l) => PHASES[id].test(l));

// ---- where the log is ----------------------------------------------------------------------------------

test('#140 the analysis writes a log in the workspace, its path in the state, never in the repository', { timeout: 120000 }, async (t) => {
  const { ws, end, projectId, source } = await analysis(t);
  const log = logOf(end);
  assert.equal(log.trim().length > 0, true, 'the log is not empty');
  assert.equal(inside(ws.root, end.logPath), true, `the log is in the workspace: ${end.logPath}`);
  assert.equal(inside(ws.repos, end.logPath), false, `the log is not in the clones' folder: ${end.logPath}`);
  assert.equal(inside(source, end.logPath), false, 'the log is not in the source repository');
  const { readProject } = require('../../domains/project/projects');
  const folder = readProject(ws.projects, projectId).folder;
  assert.equal(inside(folder, end.logPath), false, `the log is not in the clone: ${folder}`);
});

test('#140 the analysis only reads: the clone\'s git status stays clean', { timeout: 120000 }, async (t) => {
  const { ws, projectId } = await analysis(t);
  const { readProject } = require('../../domains/project/projects');
  const folder = readProject(ws.projects, projectId).folder;
  assert.equal(git(folder, 'status', '--porcelain').trim(), '', 'nothing written in the clone');
});

// ---- each phase's start and end --------------------------------------------------------------------------

test('#140 the log has a start and an end line for each phase, the end with its time and cost', { timeout: 120000 }, async (t) => {
  const { end } = await analysis(t);
  const lines = linesOf(logOf(end));
  for (const id of Object.keys(PHASES)) {
    const start = firstLine(lines, id);
    const { at, line } = endLine(lines, id);
    assert.equal(start >= 0, true, `a line names the phase ${id}:\n${lines.join('\n')}`);
    assert.equal(at >= 0, true, `an end line of ${id} with its cost:\n${lines.join('\n')}`);
    assert.equal(start < at, true, `${id}: its start line comes before its end line:\n${lines.join('\n')}`);
    assert.match(stripStamp(line), DURATION, `${id}'s end line has its time: ${line}`);
  }
  assert.equal(endLine(lines, 'clone').at < endLine(lines, 'projectMap').at, true, 'the clone ends before the project map');
});

test('#140 the end lines carry the cost: free for the clone and the facts, what the Oracle\'s turns cost', { timeout: 120000 }, async (t) => {
  const { end } = await analysis(t);
  const lines = linesOf(logOf(end));
  assert.match(endLine(lines, 'clone').line, /\bfree\b/i);
  assert.match(endLine(lines, 'facts').line, /\bfree\b/i);
  assert.match(endLine(lines, 'profile').line, /\$\s?0\.42\b/, `the profile's turn: ${JSON.stringify(end.jobs.profile.costUsd)}`);
  assert.match(endLine(lines, 'projectMap').line, /\$\s?0\.80?\b/, `the plan's turn plus the report's: ${JSON.stringify(end.jobs.projectMap.costUsd)}`);
});

test('#140 the clone\'s and the facts\' commands are in the log (git clone, git log)', { timeout: 120000 }, async (t) => {
  const { end } = await analysis(t);
  const log = logOf(end);
  assert.match(log, /git clone\b/);
  assert.match(log, /git log\b/);
});

// ---- the Oracle's turns ----------------------------------------------------------------------------------

test('#140 the Oracle\'s tool calls are written in words, never as a raw mcp__ id; the files it reads are named', { timeout: 120000 }, async (t) => {
  const { end } = await analysis(t);
  const log = logOf(end);
  assert.equal(log.includes('mcp__'), false, 'no raw mcp__ tool id');
  assert.match(log, /list runs/, 'the app data tool, in words ("Reading the app\'s data (list runs)")');
  assert.match(log, /src\/core\/c1\.js/, 'the file the turn read');
});

// ---- no secret -------------------------------------------------------------------------------------------

test('#140 no secret in the log: a commit message\'s token, a tool call\'s token', { timeout: 120000 }, async (t) => {
  const { end } = await analysis(t);
  const log = logOf(end);
  assert.match(log, /\becho\b/, 'the tool call that carried the token is written');
  assert.equal(log.includes(COMMIT_TOKEN), false, 'the commit message\'s token is not written');
  assert.equal(log.includes(TOOL_TOKEN), false, 'the tool call\'s token is not written');
  assert.equal(/gh[pousr]_[A-Za-z0-9]{8,}/.test(log), false, 'no GitHub token shape at all');
});

test('#140 a failed phase\'s end line says it failed and why, without the key its error carried', { timeout: 120000 }, async (t) => {
  const { end } = await analysis(t, { failReport: true });
  assert.equal(end.jobs.projectMap.status, 'failed', `the project map failed: ${JSON.stringify(end.jobs.projectMap)}`);
  const log = logOf(end);
  const { line } = endLine(linesOf(log), 'projectMap');
  assert.match(line, /fail/i, `the project map's end line says it failed: ${line}`);
  assert.match(log, /Authentication failed/, 'the error is written');
  assert.equal(log.includes(ERROR_KEY), false, 'the key in the error is not written');
  assert.equal(/sk-ant-[A-Za-z0-9_-]{8,}/.test(log), false, 'no API key shape at all');
});
