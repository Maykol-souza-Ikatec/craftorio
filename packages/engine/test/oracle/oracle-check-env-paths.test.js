// The Oracle's checker (packages/engine/domains/oracle/oracle-check.js): the command runs with the
// suite's allowlisted environment (packages/engine/engine/child-env.js).
// Seam: runCheck on a small git repository in a temp folder (node runs a tiny script; no model call).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { runCheck } = require('../../domains/oracle/oracle-check');

const SECRETS = { AWS_SECRET_ACCESS_KEY: 'x', ANTHROPIC_API_KEY: 'x', GITHUB_TOKEN: 'x', SSH_AUTH_SOCK: 'x' };

function withEnv(t, vars) {
  const before = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  t.after(() => {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

const tmpDir = (t, prefix) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

// a repository with one commit on `main`: keys.js prints the names of its environment
function repoWith(t, files) {
  const root = tmpDir(t, 'oracle-check-');
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), text);
  }
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
  return { root, repo, checksDir: path.join(root, 'checks') };
}

test('the checker runs the command with the allowlisted environment: PATH passes, keys and tokens do not', { timeout: 60000 }, async (t) => {
  withEnv(t, SECRETS);
  const { repo, checksDir } = repoWith(t, { 'keys.js': "for (const k of Object.keys(process.env)) console.log('KEY ' + k.toUpperCase());\n" });
  const out = await runCheck({ folder: repo, branch: 'main', command: 'node keys.js', checksDir });
  assert.equal(out.ok, true, out.text);
  const keys = out.text.split(/\r?\n/).filter((l) => l.startsWith('KEY ')).map((l) => l.slice(4));
  assert.ok(keys.includes('PATH'), keys.join(','));
  assert.ok(keys.includes('CRAFTORIO_SIMULATION_ONLY'), keys.join(','));
  for (const k of Object.keys(SECRETS)) assert.ok(!keys.includes(k), `${k} must not reach a check`);
});
