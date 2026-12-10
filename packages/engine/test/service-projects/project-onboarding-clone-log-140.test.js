// #140 (review round 1): the clone's lines in the onboarding's analysis log, through the real onboarding area
// (createOnboarding's start, projects.js startClone's onStep): a repository's `$ git clone <url> <folder>` and a plain
// folder's copy ("Copying the files…", no git clone) come right after the Clone's start line, although the clone job
// runs them before the onboarding state exists; then the Clone's end line. Real git on folders in os.tmpdir(); the
// analysis jobs are stubs (nothing calls a model).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { execFileSync } = require('child_process');

const { createOnboarding } = require('../../service/areas/project-onboarding');

const git = (cwd, args) => execFileSync('git', ['-c', 'user.name=Owner', '-c', 'user.email=owner@example.com', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'maintenance.auto=false', '-c', 'gc.auto=0', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function tmp(t, prefix = 'clone-log-140-') {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  return dir;
}

function folderWith(t, files, name = 'notes') {
  const folder = path.join(tmp(t, 'clone-log-140-src-'), name);
  fs.mkdirSync(folder);
  for (const [rel, content] of Object.entries(files)) fs.writeFileSync(path.join(folder, rel), content);
  return folder;
}

const noJobs = { facts: async () => ({}), profile: async () => ({ profile: {} }), projectMap: async () => ({}) };

function setup(t) {
  const root = tmp(t);
  const projectsDir = path.join(root, 'projects');
  const reposDir = path.join(root, 'repos');
  const ob = createOnboarding({
    projectsDir,
    reposDir,
    cli: async () => ({ installed: true, signedIn: true }),
    jobs: noJobs,
    slotsDir: path.join(root, 'locks'),
    platformCli: async () => ({ ok: false, out: 'not called in a test' }),
    pushCheck: async () => ({ ok: true }),
  });
  return { ob, reposDir };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// the onboarding past its clone (ready, or failed)
async function cloned(ob, id) {
  let last;
  for (let i = 0; i < 400; i++) {
    last = await ob.status(id);
    if (last?.jobs?.clone?.status === 'done' || last?.jobs?.clone?.status === 'failed') return last;
    await pause(25);
  }
  return last;
}

// the log's lines without their [ISO time] prefix
const linesOf = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => l.replace(/^\[[^\]]+\]\s?/, ''));

test('#140 a repository\'s import logs "$ git clone <url> <folder>" right after the Clone\'s start line, then its end', { timeout: 30000 }, async (t) => {
  const repo = folderWith(t, { 'README.md': '# r\n' }, 'widgets');
  git(repo, ['init', '-q']);
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', 'one']);
  const { ob } = setup(t);
  const s = await ob.start({ name: 'Widgets', repo: pathToFileURL(repo).href });
  const state = await cloned(ob, s.projectId);
  assert.equal(state?.jobs?.clone?.status, 'done', JSON.stringify(state));
  const lines = linesOf(state.logPath);
  const start = lines.findIndex((l) => /Clone started/.test(l));
  assert.equal(start >= 0, true, lines.join('\n'));
  assert.match(lines[start + 1] || '', /^\$ git clone \S+ \S*widgets/, lines.join('\n'));
  const end = lines.findIndex((l) => /Clone done in/.test(l));
  assert.equal(end > start + 1, true, `the end line after the command:\n${lines.join('\n')}`);
});

test('#140 a plain folder\'s import logs the copy of its files (no git clone) right after the Clone\'s start line', { timeout: 30000 }, async (t) => {
  const folder = folderWith(t, { 'index.html': '<p>hi</p>' });
  const { ob } = setup(t);
  const s = await ob.start({ name: 'Notes', repo: pathToFileURL(folder).href });
  const state = await cloned(ob, s.projectId);
  assert.equal(state?.jobs?.clone?.status, 'done', JSON.stringify(state));
  const lines = linesOf(state.logPath);
  const start = lines.findIndex((l) => /Clone started/.test(l));
  assert.equal(start >= 0, true, lines.join('\n'));
  assert.match(lines[start + 1] || '', /^Copying the files of /, lines.join('\n'));
  assert.equal(lines.some((l) => l.startsWith('$ git clone')), false, `no git clone for a plain folder:\n${lines.join('\n')}`);
});
