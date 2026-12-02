// #232 (test writer): edges of the suite's environment red (runSuite `blockedScripts`): Windows paths
// (backslashes, the deps cache's real path in the require stack), a scoped package, and a red mixing a
// blocked native module with other failures. runSuite runs with a stubbed `run`: no process is spawned.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runSuite } = require('../engine/suite-step');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const block = (file, name, lines) => `test at ${file}:3:1\n✖ ${name} (1ms)\n${lines.map((l) => `  ${l}`).join('\n')}\n\n`;

async function suiteWith(t, failures, blockedScripts) {
  const cwd = tmp(t, 'suite-232e-');
  const runDir = tmp(t, 'suite-232e-run-');
  for (const f of failures) {
    fs.mkdirSync(path.join(cwd, path.dirname(f.file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, f.file), "require('node:test');\n");
  }
  const text = `✖ failing tests:\n\n${failures.map((f) => block(f.file, f.name, f.error)).join('')}ℹ pass 1\nℹ fail ${failures.length}\n`;
  const run = async ({ logFile }) => { fs.appendFileSync(logFile, text); return { code: 1, timedOut: false, error: null }; };
  return runSuite({ command: 'npm test', cwd, runDir, round: 1, run, timeoutMs: 30e3, blockedScripts });
}

// node-pty on Windows, loaded through the worktree's link into the deps cache (the real path in the stack)
const NODE_PTY_WINDOWS = [
  "Error: Failed to load native module: pty.node, checked: build\\Release, build\\Debug, prebuilds\\win32-x64: Error: Cannot find module '..\\build\\Debug\\pty.node'",
  'Require stack:',
  '- C:\\Users\\eduardo\\multiagent-workspace\\cache\\deps\\craftorio\\a8c160e1f00d2c3b4a5e6f70\\node_modules\\node-pty\\lib\\utils.js',
];
const SCOPED = [
  "Error: Cannot find module '/w/node_modules/@napi-rs/canvas/build/Release/skia.node'",
  'Require stack:',
  '- /w/node_modules/@napi-rs/canvas/index.js',
];
const ASSERTION = ['AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:', '1 !== 2'];

test('#232 a Windows require stack (backslashes, the deps cache path) still names the blocked package', async (t) => {
  const out = await suiteWith(t, [{ file: 'test/service/gates.test.js', name: 'opens a terminal gate', error: NODE_PTY_WINDOWS }], ['node-pty@1.1.0']);
  assert.equal(out.status, 'fail');
  assert.equal(out.failure_kind, 'environment');
  assert.match(String(out.cause), /node-pty/);
});

test('#232 a scoped package whose install script was blocked is recognised by its full name', async (t) => {
  const out = await suiteWith(t, [{ file: 'test/render.test.js', name: 'renders', error: SCOPED }], ['@napi-rs/canvas@0.1.50']);
  assert.equal(out.failure_kind, 'environment');
  assert.match(String(out.cause), /@napi-rs\/canvas/);
});

test('#232 a package that only shares a prefix with a blocked one is not taken for it', async (t) => {
  const PREFIX = ["Error: Cannot find module '/w/node_modules/node-pty-prebuilt/build/Release/pty.node'", 'Require stack:', '- /w/node_modules/node-pty-prebuilt/lib/index.js'];
  const out = await suiteWith(t, [{ file: 'test/a.test.js', name: 'spawns', error: PREFIX }], ['node-pty@1.1.0']);
  assert.notEqual(out.failure_kind, 'environment');
});

test('#232 a red mixing the blocked native module with an assertion failure is still reported as the environment', async (t) => {
  const NODE_PTY = ["Error: Failed to load native module: pty.node, checked: build/Release: Error: Cannot find module '../build/Release/pty.node'", 'Require stack:', '- /w/node_modules/node-pty/lib/utils.js'];
  const out = await suiteWith(t, [
    { file: 'test/service/local-preview.test.js', name: 'starts a preview', error: NODE_PTY },
    { file: 'test/a.test.js', name: 'adds', error: ASSERTION },
  ], ['node-pty@1.1.0']);
  assert.equal(out.status, 'fail');
  assert.equal(out.failures.length, 2, 'every failure is kept for the person at the gate');
  assert.equal(out.failure_kind, 'environment');
});
