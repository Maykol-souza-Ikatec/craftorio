// #522 e2e-wide.js and templates.js `e2e_wide(dir, base)`: the changed files every screen loads (the project's
// e2e-suites.json `everyScreen`, `!glob` leaving files out), minus the files a suite's `sources` names; feature's
// transitions run the e2e step on them. Through render/evalExpr, as a workflow's `when:` reads it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { everyScreenFiles } = require('../../engine/e2e-wide');
const { evalExpr, render } = require('../../engine/run/templates');

// an empty global config of its own: git on Windows refuses os.devNull (`\\.\nul`) as GIT_CONFIG_GLOBAL
const CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wide522-cfg-'));
fs.writeFileSync(path.join(CONFIG_DIR, 'config'), '');
process.on('exit', () => fs.rmSync(CONFIG_DIR, { recursive: true, force: true }));
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: path.join(CONFIG_DIR, 'config'), GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const CONFIG = {
  everyScreen: ['packages/shared/**', 'packages/ui-kit/*.js', '!**/test/**', '!*.md'],
  suites: [{ front: 'build', suite: 'roadmap', folder: 'fronts/build/features/roadmap', sources: ['fronts/build/views/roadmap/**', 'packages/shared/roadmap-model*'] }],
};

function project(t, config = CONFIG) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wide522-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (config) fs.writeFileSync(path.join(dir, 'e2e-suites.json'), JSON.stringify(config));
  return dir;
}

function write(dir, file) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), `${file}\n`);
}

test('#522 everyScreenFiles keeps the files every screen loads, not the left out ones nor those a suite names', (t) => {
  const dir = project(t);
  const files = [
    'packages/shared/run-inputs.js', 'packages/shared/test/run-inputs.test.js', 'packages/shared/README.md',
    'packages/shared/roadmap-model.js', 'packages/ui-kit/button.js', 'packages/ui-kit/views/x/x.js',
    'packages/engine/engine/suite-step.js', 'fronts\\build\\views\\roadmap\\roadmap.js',
  ];
  assert.deepEqual(everyScreenFiles(dir, files), ['packages/shared/run-inputs.js', 'packages/ui-kit/button.js']);
});

test('#522 everyScreenFiles is empty without e2e-suites.json, without `everyScreen` or without a folder', (t) => {
  assert.deepEqual(everyScreenFiles(project(t, null), ['packages/shared/run-inputs.js']), []);
  assert.deepEqual(everyScreenFiles(project(t, { suites: CONFIG.suites }), ['packages/shared/run-inputs.js']), []);
  assert.deepEqual(everyScreenFiles('', ['packages/shared/run-inputs.js']), []);
});

test('#522 e2e_wide lists the branch\'s changed files that reach every screen, [] for a narrow branch', (t) => {
  const dir = project(t);
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'run');
  const wide = (base) => Number(render('{{ (dir | e2e_wide(base)) | length }}', { dir, base }));
  write(dir, 'fronts/build/views/roadmap/roadmap.js');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'narrow');
  assert.equal(wide('main'), 0, 'a screen of its own: no wide file');
  write(dir, 'packages/shared/run-inputs.js');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'wide');
  assert.equal(wide('main'), 1);
  assert.equal(wide(''), 0, 'no base');
  assert.equal(evalExpr('(dir | e2e_wide(base)) | length', { dir: '', base: 'main' }), false, 'no folder (a simulation)');
  assert.equal(evalExpr("x == 'write_and_run' and (scope == 'scenarios' or (dir | e2e_wide(base)) | length)", { x: 'write_and_run', scope: 'none', dir, base: 'main' }), true, 'feature\'s `when:` takes the e2e step');
});
