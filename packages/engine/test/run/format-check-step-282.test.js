// #282: the `format_check` step of the Style workflow (packages/engine/engine/run/format-check-step.js
// runFormatCheckStep) on a small run state (as test/commit-check-step-279.test.js), in throwaway repositories, no
// network: a formatting-only diff passes and its leftovers are committed as `style: … (#n)`; a logic change fails,
// names the file and commits nothing; nothing changed passes; the step is skipped without a checkout, without a
// base, in a simulated run and when git cannot read the base; a file with a non-ASCII name is read by its name.
require('../../domains/run').useRunComposition(); // #179: the run's own machine steps come with its composition too
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { WorkflowRun } = require('../../engine/workflow');

// an isolated git config: a committer for the engine's own commit, no signing, no system config
const gitConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-282f-')), 'config');
fs.writeFileSync(gitConfig, '[user]\n\tname = t\n\temail = t@t\n[commit]\n\tgpgsign = false\n[init]\n\tdefaultBranch = main\n');
process.env.GIT_CONFIG_GLOBAL = gitConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function tmp(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'format-check-282-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}
const write = (dir, file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};
// main with the given files committed, then the run's branch checked out
function repo(t, files) {
  const dir = tmp(t);
  git(dir, 'init', '-q');
  for (const [file, text] of Object.entries(files)) write(dir, file, text);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'chore: start');
  git(dir, 'switch', '-q', '-c', 'run1');
  return dir;
}

function runState(t, { dir, worktree, simulated = false, base = 'main' }) {
  return Object.assign(Object.create(WorkflowRun.prototype), {
    mock: false, machine: { simulated }, runDir: tmp(t), runId: 'run-282',
    issues: [{ number: 282, url: 'https://github.com/o/r/issues/282' }],
    worktree: worktree === undefined ? (dir ? { dir, workDir: dir, base } : null) : worktree,
    ctx: { worktree_dir: dir, inputs: {}, steps: {} },
    abort: new AbortController(), wf: {}, emitEvent: () => {},
  });
}
const check = (state) => state.runFormatCheckStep({ id: 'format_proof', type: 'format_check' }, { visits: 1 });
const head = (dir) => git(dir, 'rev-parse', 'HEAD');
const subject = (dir) => git(dir, 'log', '-1', '--format=%s');
const dirty = (dir) => git(dir, 'status', '--porcelain');

const ADD = 'function add(a,b){\nreturn a+b}\nmodule.exports={add}\n';

test('#282 format_check: a formatting-only diff passes and the formatter\'s leftovers are committed as style (#282)', async (t) => {
  const dir = repo(t, { 'src/add.js': ADD, 'README.md': '# Title  \n' });
  write(dir, 'src/add.js', 'function add(a, b) {\n  return a + b;\n}\nmodule.exports = { add };\n');
  write(dir, 'README.md', '# Title\n');
  const before = head(dir);
  const out = await check(runState(t, { dir }));
  assert.equal(out.kind, 'format_check');
  assert.equal(out.status, 'pass', out.message);
  assert.equal(out.round, 1);
  assert.deepEqual([...out.files].sort(), ['README.md', 'src/add.js']);
  assert.notEqual(head(dir), before, 'a new commit');
  assert.equal(out.commit, head(dir));
  assert.match(subject(dir), /^style: .+\(#282\)$/);
  assert.equal(dirty(dir), '', 'nothing left uncommitted');
});

test('#282 format_check: a formatter change already committed on the branch passes with no new commit', async (t) => {
  const dir = repo(t, { 'src/add.js': ADD });
  write(dir, 'src/add.js', 'function add(a, b) {\n  return a + b;\n}\nmodule.exports = { add };\n');
  git(dir, 'commit', '-q', '-am', 'style: format (#282)');
  const before = head(dir);
  const out = await check(runState(t, { dir }));
  assert.equal(out.status, 'pass', out.message);
  assert.deepEqual(out.files, ['src/add.js']);
  assert.equal(head(dir), before);
  assert.equal(out.commit ?? null, null);
});

test('#282 format_check: a logic change fails, names the file as a refactor and commits nothing', async (t) => {
  const dir = repo(t, { 'src/add.js': ADD, 'src/ok.js': 'let x=1\n' });
  write(dir, 'src/add.js', 'function add(a, b) {\n  return a - b;\n}\nmodule.exports = { add };\n');
  write(dir, 'src/ok.js', 'let x = 1;\n');
  const before = head(dir);
  const out = await check(runState(t, { dir }));
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.files, ['src/add.js']);
  assert.match(out.reason, /src\/add\.js/);
  assert.match(out.message, /refactor/i);
  assert.equal(head(dir), before, 'no commit');
  assert.notEqual(dirty(dir), '', 'the change stays in the worktree for the owner');
});

test('#282 format_check: a file the formatter added fails (a formatter adds no file)', async (t) => {
  const dir = repo(t, { 'src/add.js': ADD });
  write(dir, 'src/new.js', 'module.exports = 1;\n');
  const out = await check(runState(t, { dir }));
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.files, ['src/new.js']);
});

test('#282 format_check: nothing changed passes, with no commit', async (t) => {
  const dir = repo(t, { 'src/add.js': ADD });
  const before = head(dir);
  const out = await check(runState(t, { dir }));
  assert.equal(out.status, 'pass', out.message);
  assert.deepEqual(out.files, []);
  assert.equal(head(dir), before);
});

test('#282 format_check: a file with a non-ASCII name is read by its name (formatting only passes, a logic change fails)', async (t) => {
  const dir = repo(t, { 'src/ação.js': ADD, 'docs/café.md': '# Café  \n' });
  write(dir, 'src/ação.js', 'function add(a, b) {\n  return a + b;\n}\nmodule.exports = { add };\n');
  write(dir, 'docs/café.md', '# Café\n');
  const pass = await check(runState(t, { dir }));
  assert.equal(pass.status, 'pass', pass.message);
  assert.deepEqual([...pass.files].sort(), ['docs/café.md', 'src/ação.js']);
  assert.equal(dirty(dir), '');

  write(dir, 'src/ação.js', 'function add(a, b) {\n  return a * b;\n}\nmodule.exports = { add };\n');
  const fail = await check(runState(t, { dir }));
  assert.equal(fail.status, 'fail');
  assert.deepEqual(fail.files, ['src/ação.js']);
});

test('#282 format_check is skipped without a checkout, in a simulated run and without a base', async (t) => {
  const none = await check(runState(t, { dir: path.join(os.tmpdir(), 'format-check-282-missing-dir') }));
  assert.equal(none.status, 'skipped');
  assert.match(none.message, /checkout/);

  const dir = repo(t, { 'src/add.js': ADD });
  write(dir, 'src/add.js', 'function add(a, b) {\n  return a - b;\n}\nmodule.exports = { add };\n');
  const simulated = await check(runState(t, { dir, simulated: true }));
  assert.equal(simulated.status, 'skipped');
  assert.match(simulated.message, /simulated/);

  const noBase = await check(runState(t, { dir, worktree: { dir, workDir: dir, base: '' } }));
  assert.equal(noBase.status, 'skipped');
  assert.match(noBase.message, /base/);
  assert.deepEqual(noBase.files, []);
});

test('#282 format_check is skipped, never passed, when git cannot read the base', async (t) => {
  const dir = repo(t, { 'src/add.js': ADD });
  write(dir, 'src/add.js', 'function add(a, b) {\n  return a - b;\n}\nmodule.exports = { add };\n');
  const out = await check(runState(t, { dir, base: 'no-such-branch' }));
  assert.equal(out.status, 'skipped', out.message);
  assert.match(out.message, /could not be read/);
});
