// #232 (acceptance tests, written before the code): a suite red because a native module of a package
// whose install script was blocked is missing is an environment problem, not a failing test.
// Interface assumed (packages/engine/engine/suite-step.js runSuite):
//   runSuite({ ..., blockedScripts: ['<name>@<version>', ...] }) — the run's blocked install scripts
//   (deps.ready `scripts_blocked`). When the failures name a native module of one of those packages
//   ("Failed to load native module", "Cannot find module …/<pkg>/…/*.node"), the output is
//   `status: 'fail'`, `failure_kind: 'environment'` and a `cause` naming the package; other reds keep
//   no environment kind.
// The bundled feature.yaml (#306: what the repository's own AI Development hero copies became) routes
// that output to its `check_environment` gate before any route that hands the red to the test writer or
// the developer.
// runSuite runs with a stubbed `run` (the child-process boundary): no real process is spawned.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { runSuite } = require('../../engine/suite-step');

const ROOT = path.join(__dirname, '..', '..', '..', '..');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const failure = (file, name, errorLines) => `test at ${file}:3:1\n✖ ${name} (1ms)\n${errorLines.map((l) => `  ${l}`).join('\n')}\n\n`;

// what node-pty throws when build/Release/pty.node was never built (#215's 7 failures)
const NODE_PTY = [
  "Error: Failed to load native module: pty.node, checked: build/Release, build/Debug, prebuilds/linux-x64: Error: Cannot find module '../build/Debug/pty.node'",
  'Require stack:',
  '- /w/node_modules/node-pty/lib/utils.js',
];
const SQLITE = [
  "Error: Cannot find module '/w/node_modules/better-sqlite3/build/Release/better_sqlite3.node'",
  'Require stack:',
  '- /w/node_modules/better-sqlite3/lib/database.js',
];
const ASSERTION = ['AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:', '1 !== 2'];

async function suiteWith(t, failures, blockedScripts) {
  const cwd = tmp(t, 'suite-232-');
  const runDir = tmp(t, 'suite-232-run-');
  for (const f of failures) {
    fs.mkdirSync(path.join(cwd, path.dirname(f.file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, f.file), "require('node:test');\n");
  }
  const text = `✖ failing tests:\n\n${failures.map((f) => failure(f.file, f.name, f.error)).join('')}ℹ pass 3\nℹ fail ${failures.length}\n`;
  const run = async ({ logFile }) => {
    fs.appendFileSync(logFile, text);
    return { code: 1, timedOut: false, error: null };
  };
  return runSuite({ command: 'npm test', cwd, runDir, round: 1, run, timeoutMs: 30e3, blockedScripts });
}

test('#232 a missing pty.node of a package whose install script was blocked is an environment failure naming the package', async (t) => {
  const out = await suiteWith(t, [
    { file: 'test/service/local-preview.test.js', name: 'starts a preview', error: NODE_PTY },
    { file: 'test/service/gates.test.js', name: 'opens a terminal gate', error: NODE_PTY },
  ], ['node-pty@1.1.0']);
  assert.equal(out.status, 'fail');
  assert.equal(out.failure_kind, 'environment', `reported as an environment problem: ${JSON.stringify({ failure_kind: out.failure_kind, cause: out.cause })}`);
  assert.equal(typeof out.cause, 'string');
  assert.match(out.cause, /node-pty/, 'the cause names the package whose install script was blocked');
});

test('#232 "Cannot find module …/*.node" of a blocked package is an environment failure too', async (t) => {
  const out = await suiteWith(t, [{ file: 'test/db.test.js', name: 'opens the index', error: SQLITE }], ['better-sqlite3@11.0.0']);
  assert.equal(out.status, 'fail');
  assert.equal(out.failure_kind, 'environment');
  assert.match(String(out.cause), /better-sqlite3/);
});

test('#232 a missing native module of a package whose script was not blocked stays a test failure', async (t) => {
  const out = await suiteWith(t, [{ file: 'test/service/local-preview.test.js', name: 'starts a preview', error: NODE_PTY }], []);
  assert.equal(out.status, 'fail');
  assert.notEqual(out.failure_kind, 'environment');
});

test('#232 an ordinary assertion failure stays a test failure even when a script was blocked', async (t) => {
  const out = await suiteWith(t, [{ file: 'test/a.test.js', name: 'adds', error: ASSERTION }], ['node-pty@1.1.0']);
  assert.equal(out.status, 'fail');
  assert.notEqual(out.failure_kind, 'environment');
});

for (const file of ['feature.yaml']) {
  test(`#232 ${file}: a suite red from the environment goes to check_environment before the test writer or the developer`, () => {
    const wf = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', file), 'utf8'));
    const suite = wf.steps.find((s) => s.id === 'suite');
    assert.equal(!!wf.steps.find((s) => s.id === 'check_environment'), true, 'the workflow has the check_environment gate');
    const onFail = (suite.transitions || []).filter((tr) => /output\.status == 'fail'/.test(String(tr.when)));
    assert.equal(onFail.length > 0, true);
    const first = onFail[0];
    assert.match(String(first.when), /output\.failure_kind == 'environment'/, `the first red route is the environment one: ${first.when}`);
    assert.equal(first.goto, 'check_environment');
  });
}
