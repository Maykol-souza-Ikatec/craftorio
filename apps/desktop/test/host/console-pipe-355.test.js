// #355: the main process writes to a console whose pipe is gone (the launching terminal was closed,
// or its redirected output went away). Node reports the failed write as an 'error' event on
// process.stdout / process.stderr after console.log / console.error returned, so with no listener it
// is an uncaught exception: Electron shows "A JavaScript error occurred in the main process ...
// EPIPE: broken pipe, write" and the app (the engine too, in local mode) freezes until it is closed.
// apps/desktop/host/console-pipe.js drops EPIPE on both streams and lets every other error through;
// apps/desktop/host/main.js installs it at startup, before anything logs.
// Each case runs a child Node process whose console pipe the test closes, then tells the child to log.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const HOST = path.join(__dirname, '..', '..', 'host');
const mainSrc = fs.readFileSync(path.join(HOST, 'main.js'), 'utf8');

// argv[1]: 'guarded' (installs host/console-pipe.js as main.js does) or 'unguarded' (today's main process).
// On "go" on stdin it logs to the (closed) console; on "eio" it raises another error on stdout.
// Node's own global console swallows its write errors, Electron's main-process console does not (the
// dialog of #355 came from console.error): the child logs through a Console that lets them through
// (ignoreErrors: false), and writes to the streams directly too, as packages/engine code may.
const CHILD = `
const { Console } = require('console');
globalThis.console = new Console({ stdout: process.stdout, stderr: process.stderr, ignoreErrors: false });
const mode = process.argv[1];
if (mode === 'guarded') require(${JSON.stringify(path.join(HOST, 'console-pipe.js'))}).ignoreBrokenPipe();
process.stdin.on('data', (d) => {
  if (String(d).includes('eio')) {
    const e = new Error('stdout failed for another reason');
    e.code = 'EIO';
    process.stdout.emit('error', e);
    return;
  }
  for (let i = 0; i < 100; i++) console.log('main process line ' + i);
  process.stdout.write('a direct write\\n');
  console.error('main process error line');
  setTimeout(() => process.exit(0), 300);
});
`;

/** Runs the child, closes the given console pipes, sends `command`; resolves { code, stderr }. */
function runChild(mode, { close = ['stdout'], command = 'go' } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', CHILD, mode], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stderr }));
    let open = close.length;
    const go = () => { if (--open === 0) child.stdin.write(`${command}\n`); };
    if (!open) child.stdin.write(`${command}\n`);
    for (const name of close) {
      child[name].on('close', go);
      child[name].destroy();
    }
  });
}

test('#355 the failure: without the guard, a console write to a closed stdout crashes the process with EPIPE', async (t) => {
  const { code, stderr } = await runChild('unguarded');
  t.diagnostic(stderr.split('\n').find((l) => /EPIPE/.test(l)) || stderr);
  assert.equal(code, 1, 'an uncaught exception ends the process');
  assert.match(stderr, /EPIPE/);
});

test('#355 main.js ignores a broken console pipe at startup, before anything logs', () => {
  const call = mainSrc.search(/\bignoreBrokenPipe\(/);
  assert.ok(call >= 0, 'apps/desktop/host/main.js calls ignoreBrokenPipe() from ./console-pipe');
  assert.match(mainSrc, /require\('\.\/console-pipe'\)/);
  const capture = mainSrc.indexOf('mainLog.capture()');
  const firstLog = mainSrc.search(/\bconsole\.(log|info|warn|error)\(/);
  assert.ok(call < capture, 'installed before mainLog.capture()');
  assert.ok(firstLog < 0 || call < firstLog, 'installed before the first console call');
});

test('#355 a closed stdout no longer crashes the main process: the writes are dropped', async () => {
  const { code, stderr } = await runChild('guarded');
  assert.equal(code, 0, `the process kept running (stderr: ${stderr})`);
  assert.doesNotMatch(stderr, /EPIPE/);
  assert.match(stderr, /main process error line/, 'stderr, still open, keeps working');
});

test('#355 closed stdout and stderr: the process keeps running', async () => {
  const { code } = await runChild('guarded', { close: ['stdout', 'stderr'] });
  assert.equal(code, 0);
});

// a console that throws its write error right from console.error, as the dialog's stack shows
const throwingConsole = (code) => {
  const fail = () => { throw Object.assign(new Error(`${code}: write`), { code }); };
  return { log: fail, info: fail, warn: fail, error: fail, debug: fail };
};

test('#355 a console that throws EPIPE from console.error no longer throws', () => {
  const { ignoreBrokenPipe } = require('../../host/console-pipe');
  const con = throwingConsole('EPIPE');
  ignoreBrokenPipe({ streams: [], con });
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) assert.doesNotThrow(() => con[level]('x'));
});

test('#355 a console that throws another error still throws it', () => {
  const { ignoreBrokenPipe } = require('../../host/console-pipe');
  const con = throwingConsole('EIO');
  ignoreBrokenPipe({ streams: [], con });
  assert.throws(() => con.error('x'), { code: 'EIO' });
});

test('#355 other console stream errors still surface', async () => {
  const { code, stderr } = await runChild('guarded', { close: [], command: 'eio' });
  assert.equal(code, 1, 'an error other than EPIPE is still an uncaught exception');
  assert.match(stderr, /stdout failed for another reason/);
});
