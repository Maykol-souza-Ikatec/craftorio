// #120 the service files a Rust project's failures red on the base, as configured: acceptance tests
// written before the code.
//
// A Rust project (rust-calc, F12 of docs/agents/testing/exploratory.md) with one test red on the base
// and Settings › Execution › Base check set to file an issue ('issue') or an issue and a fix item
// ('fix'). After a merge the service's base check runs `cargo test`; the failure is filed as for node
// and pytest: one issue naming the cargo test (and with 'fix' one "Fix the base" item). A run whose
// suite step counted it as pre-existing reaches the same filing (afterStepFinished).
//
// Seams: the service area (packages/engine/service/areas/base-health.js afterBaseMerge,
// afterStepFinished) on a real git repository with a Cargo.toml and a GitHub origin, as
// base-health-cargo-109.test.js; `cargo` itself is a fake on PATH (a node script printing a libtest log
// with one red test, exit 101). In simulation the issue CLI is a no-op, so what is filed is read from
// the check's result (`issues`, `fixItem`), the issue body the base health writes next to its store
// (<workspace>/backlog/base-health/<project>/*-issue.md) and the roadmap.
//
// Assumptions:
// - A project created from a folder whose origin is a GitHub URL is filed to that repository.
// - The issue names the cargo test by its libtest name or its last path segment.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeService } = require('../service/helpers');
const { SUITE_SLOT_ENV } = require('../../engine/machine-slot');

const loadArea = () => require('../../service/areas/base-health');
const loadHealth = () => require('../../domains/project/base-health');
const loadRoadmap = () => require('../../domains/roadmap/roadmap');

const RED = 'tests::legacy_rounding';
const LOG = [
  '     Running unittests src/lib.rs (target/debug/deps/calc-1a2b3c4d5e6f7a8b)',
  'running 2 tests',
  'test tests::adds ... ok',
  `test ${RED} ... FAILED`,
  '',
  'failures:',
  '',
  `---- ${RED} stdout ----`,
  `thread '${RED}' panicked at src/lib.rs:9:5:`,
  'assertion `left == right` failed',
  '  left: 3',
  ' right: 4',
  '',
  'failures:',
  `    ${RED}`,
  '',
  'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s',
  '',
  'error: test failed, to rerun pass `--lib`',
].join('\n');

let saved;
test.beforeEach(() => { saved = { locks: process.env.CRAFTORIO_LOCKS_DIR, inherit: process.env[SUITE_SLOT_ENV], path: process.env.PATH }; delete process.env[SUITE_SLOT_ENV]; });
test.afterEach(() => {
  for (const [k, v] of [['CRAFTORIO_LOCKS_DIR', saved.locks], [SUITE_SLOT_ENV, saved.inherit], ['PATH', saved.path]]) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

// a fake `cargo` first on PATH: prints LOG, exits 101
function fakeCargo(t) {
  require('../../engine/providers').resolveCommand('git');
  const bin = tmp(t, 'bh120-bin-');
  const script = path.join(bin, 'cargo.js');
  fs.writeFileSync(script, `process.stdout.write(${JSON.stringify(`${LOG}\n`)});\nprocess.exitCode = 101;\n`);
  fs.writeFileSync(path.join(bin, 'cargo'), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'cargo.cmd'), `@"${process.execPath}" "${script}" %*\r\n`);
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH || ''}`;
}

// a git repository on main with a Cargo.toml and a GitHub origin
function rustRepo(t, { origin = true } = {}) {
  const dir = tmp(t, 'bh120-repo-');
  const cfg = path.join(tmp(t, 'bh120-gitcfg-'), 'config');
  fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'Cargo.toml'), '[package]\nname = "calc"\nversion = "0.1.0"\nedition = "2021"\n');
  fs.writeFileSync(path.join(dir, 'src', 'lib.rs'), '// printed by the fake cargo\n');
  git('init', '-q');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
  if (origin) git('remote', 'add', 'origin', 'https://github.com/o/rust-calc.git');
  return dir;
}

async function setup(t, onRed, { origin = true } = {}) {
  fakeCargo(t);
  const { service, api } = makeService(t);
  process.env.CRAFTORIO_LOCKS_DIR = tmp(t, 'bh120-locks-');
  api['settings:set']({ baseCheck: { onRed } });
  const project = await api['projects:create']({ name: 'rust-calc', folder: rustRepo(t, { origin }) });
  const area = loadArea()({ ws: service.workspace(), active: new Map(), isReleaseRun: () => false, notify: () => {}, events: { emit: () => {} } });
  const ws = service.workspace();
  // the issue bodies the base health wrote for the project
  const bodies = () => {
    const dir = path.join(ws.root, 'backlog', 'base-health', project.id);
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('-issue.md')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')) : [];
  };
  const fixStages = () => loadRoadmap().readRoadmap(ws.backlog, project.id).stages.filter((s) => s.name === 'Fix the base').length;
  return { area, project, ws, bodies, fixStages };
}

const namesRed = (s) => String(s || '').includes(RED.split('::').pop());

test('#120 service base check on a Rust project, set to file an issue: the cargo failure red on the base is filed once, naming its test', async (t) => {
  const { area, project, bodies, fixStages } = await setup(t, 'issue');
  const r = await area.afterBaseMerge({ projectId: project.id, runId: 'run-120', mock: false }, { base: 'main', tested: 'merge' });
  assert.equal(r.status, 'red', `the check: ${JSON.stringify({ status: r.status, error: r.error })}`);
  assert.equal((r.issues || []).length, 1, `one issue filed: ${JSON.stringify(r.issues)}`);
  assert.equal(namesRed(r.issues[0].test), true, `the issue is the cargo test's: ${JSON.stringify(r.issues)}`);
  const written = bodies();
  assert.equal(written.length, 1, 'one issue body written');
  assert.equal(namesRed(written[0]), true, 'the issue body names the cargo test');
  assert.equal(fixStages(), 0, "'issue' adds no fix item");
});

// (the fix item needs the created issue's number, which the simulated CLI does not return: covered
// with a faked CLI in test/project/base-health-cargo-120.test.js)
test('#120 service base check on a Rust project, set to an issue and a fix item: the cargo failure is filed', async (t) => {
  const { area, project, bodies } = await setup(t, 'fix');
  const r = await area.afterBaseMerge({ projectId: project.id, runId: 'run-120', mock: false }, { base: 'main', tested: 'merge' });
  assert.equal(r.status, 'red', `the check: ${JSON.stringify({ status: r.status, error: r.error })}`);
  assert.equal((r.issues || []).length, 1, `one issue filed: ${JSON.stringify(r.issues)}`);
  assert.equal(namesRed(r.issues[0].test), true, 'the issue is the cargo test\'s');
  assert.equal(bodies().filter(namesRed).length, 1, 'one issue body, naming the cargo test');
});

test('#120 a run whose cargo round counted the failure as pre-existing reaches the filing: two runs file one issue naming the test', async (t) => {
  const { area, project, ws, bodies } = await setup(t, 'issue');
  const ev = { type: 'step.finished', step_id: 'suite', output: { status: 'pass', preexisting_failures: [{ test: RED, file: '', reason: 'fails on the base too (abc12345): left: 3' }], base_check: { commit: 'abc1234def5678' } } };
  await area.afterStepFinished({ projectId: project.id, runId: 'run-1', mock: false }, ev);
  const second = await area.afterStepFinished({ projectId: project.id, runId: 'run-2', mock: false }, ev);
  assert.equal((second?.issues || []).length, 1, `the second run files the issue: ${JSON.stringify(second)}`);
  assert.equal(namesRed(second.issues[0].test), true, 'the issue is the cargo test\'s');
  assert.equal(bodies().filter(namesRed).length, 1, 'one issue body, naming the cargo test');
  const known = loadHealth().knownFailures(ws.root, project.id).filter((x) => namesRed(x.test));
  assert.equal(known.length, 1, 'one known failure for the cargo test');
});

// review round 1: a project created from a git folder with no origin files into its local backlog
// (issueTarget local), through the service's own wiring; a local issue has a number and no url, which
// the simulated CLI never gives (it returns ''), so a number proves the local backlog filed it
const localIssues = (ws, project) => require('../../domains/backlog/local-backlog').readLocalIssues(path.join(ws.root, 'backlog'), project.id);

for (const onRed of ['issue', 'fix']) {
  test(`#120 service base check on a Rust project with no repository, set to '${onRed}': the cargo failure goes to the local backlog`, async (t) => {
    const { area, project, ws, fixStages } = await setup(t, onRed, { origin: false });
    const r = await area.afterBaseMerge({ projectId: project.id, runId: 'run-120', mock: false }, { base: 'main', tested: 'merge' });
    assert.equal(r.status, 'red', `the check: ${JSON.stringify({ status: r.status, error: r.error })}`);
    assert.equal((r.issues || []).length, 1, `one issue filed: ${JSON.stringify(r.issues)}`);
    assert.equal(r.issues[0].url, null, 'a local issue has no url');
    const list = localIssues(ws, project) || [];
    assert.equal(list.length, 1, 'one local issue');
    assert.equal(Number.isInteger(list[0].number) && list[0].number > 0, true, `a local number: ${JSON.stringify(list[0].number)}`);
    assert.equal(namesRed(list[0].title) || namesRed(list[0].body), true, 'the local issue names the cargo test');
    assert.equal(fixStages(), onRed === 'fix' ? 1 : 0, `'${onRed}': fix item stages`);
  });
}

test('#120 runs of a Rust project with no repository: two runs file one local issue naming the cargo test, a third updates it', async (t) => {
  const { area, project, ws } = await setup(t, 'issue', { origin: false });
  const ev = { type: 'step.finished', step_id: 'suite', output: { status: 'pass', preexisting_failures: [{ test: RED, file: '', reason: 'fails on the base too (abc12345): left: 3' }], base_check: { commit: 'abc1234def5678' } } };
  await area.afterStepFinished({ projectId: project.id, runId: 'run-1', mock: false }, ev);
  const second = await area.afterStepFinished({ projectId: project.id, runId: 'run-2', mock: false }, ev);
  assert.deepEqual((second?.issues || []).map((x) => [x.action, x.url]), [['created', null]], JSON.stringify(second));
  const [issue] = localIssues(ws, project);
  assert.equal(namesRed(issue.title), true, `the local issue's title names the cargo test: ${issue.title}`);
  const third = await area.afterStepFinished({ projectId: project.id, runId: 'run-3', mock: false }, ev);
  assert.deepEqual((third?.issues || []).map((x) => [x.action, x.url]), [['updated', null]], JSON.stringify(third));
  const list = localIssues(ws, project);
  assert.equal(list.length, 1, 'still one local issue');
  assert.equal(list[0].number, issue.number);
  assert.equal(list[0].body.split('Still red on the base.').length - 1, 1, 'the update is appended to it');
});
