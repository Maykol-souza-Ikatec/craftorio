// #232 (the developer's own tests): the shared allowScripts rule (domains/security/allow-scripts.js) and the
// base's approvals read from the project's folder when it is not the repository's root.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { approvedScriptSpecs } = require('../../domains/security/allow-scripts');
const { projectApprovedScripts } = require('../../domains/security/dependency-guard');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

test('#232 approvedScriptSpecs keeps the package specs set to true, in order', () => {
  const text = JSON.stringify({ allowScripts: { 'node-pty@1.1.0': true, esbuild: true, 'sharp@0.33.0': false, '@scope/pkg@2.0.0': true, 'not a spec': true } });
  assert.deepEqual(approvedScriptSpecs(text), ['node-pty@1.1.0', 'esbuild', '@scope/pkg@2.0.0']);
});

test('#232 approvedScriptSpecs: no allowScripts, an array or bad JSON approve nothing', () => {
  assert.deepEqual(approvedScriptSpecs('{}'), []);
  assert.deepEqual(approvedScriptSpecs(JSON.stringify({ allowScripts: ['node-pty@1.1.0'] })), []);
  assert.deepEqual(approvedScriptSpecs('{ not json'), []);
});

test('#232 projectApprovedScripts reads the project\'s package.json in a subfolder of the repository', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'allow-scripts-232-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true, maxRetries: 5 }));
  git(repo, 'init', '-q');
  fs.mkdirSync(path.join(repo, 'app'));
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'root' }));
  fs.writeFileSync(path.join(repo, 'app', 'package.json'), JSON.stringify({ name: 'app', allowScripts: { 'sharp@0.33.0': true, 'node-pty@1.1.0': true } }));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  assert.deepEqual(projectApprovedScripts({ repo, base: 'main' }), []);
  assert.deepEqual(projectApprovedScripts({ repo, base: 'main', dir: 'app' }), ['node-pty@1.1.0', 'sharp@0.33.0']);
  assert.deepEqual(projectApprovedScripts({ repo, base: 'main', dir: 'app/' }), ['node-pty@1.1.0', 'sharp@0.33.0']);
});
