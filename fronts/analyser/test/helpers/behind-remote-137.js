// #137 fixture (not a test file): a project clone behind its remote. A bare "origin" seeded by an upstream clone
// with three commits on main; the project's folder is a clone of it (main checked out, origin/HEAD set); `advance`
// pushes a new commit upstream, so the project's main is behind origin/main until it is fast-forwarded.
// Real git in temp dirs under os.tmpdir(), its own empty global config (no machine config, no hooks).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

function behindRemote(t) {
  const base = tmp(t, 'arch137-');
  const cfg = path.join(base, 'gitconfig');
  fs.writeFileSync(cfg, '');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  const write = (dir, rel, body) => {
    const file = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  };
  const commit = (dir, message) => {
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '--no-verify', '-m', message);
    return git(dir, 'rev-parse', 'HEAD');
  };
  const origin = path.join(base, 'origin.git');
  const upstream = path.join(base, 'upstream');
  const folder = path.join(base, 'project');
  git(base, 'init', '-q', '--bare', origin);
  git(base, 'clone', '-q', origin, upstream);
  write(upstream, 'src/app.js', 'const a = 1;\nmodule.exports = a;\n');
  write(upstream, 'src/util.js', 'module.exports = 1;\n');
  commit(upstream, 'first');
  write(upstream, 'src/app.js', 'const a = 2;\nmodule.exports = a;\n');
  write(upstream, 'src/util.js', 'module.exports = 2;\n');
  commit(upstream, 'app and util');
  write(upstream, 'src/app.js', 'const a = 3;\nmodule.exports = a;\n');
  const start = commit(upstream, 'app again');
  git(upstream, 'push', '-q', 'origin', 'main');
  git(base, 'clone', '-q', origin, folder);
  let n = 0;
  // a new commit on origin/main (a merged PR), its sha
  const advance = (rel = `src/merged${++n}.js`) => {
    write(upstream, rel, `module.exports = ${n};\n`);
    write(upstream, 'src/app.js', `const a = ${10 + n};\nmodule.exports = a;\n`);
    const sha = commit(upstream, `merged PR ${n}`);
    git(upstream, 'push', '-q', 'origin', 'main');
    return sha;
  };
  const local = (...args) => git(folder, ...args);
  const sha = (ref) => local('rev-parse', ref);
  return { folder, origin, start, advance, local, sha, write: (rel, body) => write(folder, rel, body), commit: (message) => commit(folder, message) };
}

module.exports = { behindRemote, tmp };
