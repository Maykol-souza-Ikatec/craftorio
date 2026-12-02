// The exploratory battery's test repositories (#222, docs/agents/testing/exploratory.md), for the variants
// still walked by hand: node scripts/exploratory/repos.js <folder> creates, under <folder>, one repository per
// import variant and prints where each one is:
//   with-remote   a git repository whose origin is the bare copy below (L1; the PR-mode run F2 pushes there)
//   no-remote     a git repository without a remote (L2)
//   no-git        a plain folder, no git (L3)
//   docs-only     a git repository with only a README and a LICENSE (L4)
//   origin.git    the bare copy with-remote pushes to: a local "platform", nothing leaves the machine
// Every repository has a fixed identity and dates and reads no git config of the machine. Only fs and
// child_process; the automated suite (`npm run test:e2e:exploratory`) builds its own in its steps.

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

// git with no machine config (an empty global file, no system file) and a fixed author and date
function gitIn(folder, configFile) {
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: configFile, GIT_AUTHOR_DATE: '2026-10-01T10:00:00Z', GIT_COMMITTER_DATE: '2026-10-01T10:00:00Z' };
  return (args) => execFileSync('git', ['-c', 'user.name=Exploratory', '-c', 'user.email=exploratory@example.com', '-c', 'core.autocrlf=false', ...args], { cwd: folder, env, encoding: 'utf8' });
}

function writeFiles(folder, files) {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true });
    fs.writeFileSync(path.join(folder, rel), text);
  }
}

const CODE = {
  'README.md': '# Sample\n',
  'package.json': `${JSON.stringify({ name: 'sample', private: true, scripts: { test: 'node --test' } }, null, 2)}\n`,
  'src/util.js': 'const add = (a, b) => a + b;\nmodule.exports = { add };\n',
};

/** Creates the battery's repositories under dir → { docsOnly, noGit, noRemote, origin, withRemote } (paths). */
function createRepositories(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const configFile = path.join(dir, 'empty.gitconfig');
  fs.writeFileSync(configFile, '');
  const repo = (name, files) => {
    const folder = path.join(dir, name);
    fs.mkdirSync(folder, { recursive: true });
    writeFiles(folder, files);
    const git = gitIn(folder, configFile);
    git(['init', '-q', '-b', 'main']);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'First commit']);
    return { folder, git };
  };
  const origin = path.join(dir, 'origin.git');
  fs.mkdirSync(origin, { recursive: true });
  gitIn(origin, configFile)(['init', '-q', '--bare', '-b', 'main']);
  const withRemote = repo('with-remote', CODE);
  withRemote.git(['remote', 'add', 'origin', pathToFileURL(origin).href]);
  withRemote.git(['push', '-q', 'origin', 'main']);
  const noRemote = repo('no-remote', CODE);
  const docsOnly = repo('docs-only', { LICENSE: 'MIT\n', 'README.md': '# Notes\n' });
  const noGit = path.join(dir, 'no-git');
  fs.mkdirSync(noGit, { recursive: true });
  writeFiles(noGit, CODE);
  return { docsOnly: docsOnly.folder, noGit, noRemote: noRemote.folder, origin, withRemote: withRemote.folder };
}

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: node scripts/exploratory/repos.js <folder>');
    process.exit(2);
  }
  const made = createRepositories(path.resolve(dir));
  for (const [name, where] of Object.entries(made)) console.log(`${name.padEnd(10)} ${where}`);
}

module.exports = {
  createRepositories,
};
