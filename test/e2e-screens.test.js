// Acceptance tests for #218 (written before the code): a run executes the smoke set plus the E2E
// suite of each screen it changed.
//
// Seams:
// - scripts/e2e-screens.js (new): `selectE2e({ root, files, issues })` → `{ grep, suites }`, the
//   changed files mapped to the `@screen-<suite>` suites of e2e-suites.json (each suite with the
//   files that matched it: the log's "why"), and `changedFiles(base, root)` (git: the files the
//   branch changed since base, repository-relative with forward slashes);
// - scripts/e2e.js `parseArgs` (exported): `--screens <a,b>`, `--changed <base>`, `--all-lanes`;
// - playwright.config.js: `@slow` and `@webgl` left out by default like `@quarantine`, back with
//   CRAFTORIO_E2E_SLOW=1 / CRAFTORIO_E2E_WEBGL=1;
// - the feature files (the slowest scenario carries @slow) and the testing docs.
// The grep is checked the way Playwright uses it: a regex tested against a test's title, tags included.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const loadScreens = () => require('../scripts/e2e-screens');
const loadE2e = () => require('../scripts/e2e');

const titles = {
  smoke: 'start.feature.spec.js › Start › Start a run @smoke',
  issue: 'backlog.feature.spec.js › Backlog › New card @issue-218',
  issue2180: 'backlog.feature.spec.js › Backlog › Other card @issue-2180',
  roadmap: 'roadmap.feature.spec.js › Roadmap › Move an item @screen-roadmap',
  backlog: 'backlog.feature.spec.js › Backlog › Kanban board @screen-backlog',
  inbox: 'inbox.feature.spec.js › Inbox › Answer a question @screen-inbox',
  releases: 'releases.feature.spec.js › Releases › List releases @screen-releases',
  run: 'run.feature.spec.js › Run › Open a run @screen-run',
  runPulls: 'pulls.feature.spec.js › Pull requests › List the pulls @screen-run-pull-requests',
  settings: 'settings.feature.spec.js › Settings › Change the theme @screen-settings',
};

function selected(grep) {
  const re = new RegExp(grep);
  return Object.keys(titles).filter((k) => re.test(titles[k])).sort();
}

const suiteNames = (sel) => sel.suites.map((s) => s.suite).sort();

test('#218 a roadmap engine file selects @screen-roadmap plus the smoke set', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['packages/engine/domains/roadmap/roadmap-store.js'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['roadmap']);
  assert.deepEqual(selected(sel.grep), ['roadmap', 'smoke']);
});

test('#218 the chosen suite names the changed files that matched it (the log says why)', () => {
  const { selectE2e } = loadScreens();
  const file = 'packages/engine/domains/roadmap/roadmap-store.js';
  const sel = selectE2e({ root: ROOT, files: [file, 'README.md'], issues: [] });
  const roadmap = sel.suites.find((s) => s.suite === 'roadmap');
  assert.ok(roadmap, 'the roadmap suite is chosen');
  assert.deepEqual(Array.from(roadmap.files), [file]);
});

test('#218 an engine file that matches no suite runs the smoke set only', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['packages/engine/engine/suite-step.js', 'docs/agents/engine.md'], issues: [] });
  assert.deepEqual(suiteNames(sel), []);
  assert.deepEqual(selected(sel.grep), ['smoke']);
});

test('#218 files of two screens select both suites', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['fronts/plan/views/inbox/inbox.js', 'fronts/build/views/releases/releases.js'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['inbox', 'releases']);
  assert.deepEqual(selected(sel.grep), ['inbox', 'releases', 'smoke']);
});

test('#218 one file under two overlapping suites selects both, once each', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['fronts/build/views/backlog/backlog-roadmap.js', 'fronts/build/views/backlog/backlog-kanban.js'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['backlog', 'roadmap']);
});

test('#218 the issue\'s own scenarios stay selected, anchored (@issue-218 never selects @issue-2180)', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['fronts/plan/views/inbox/inbox.js'], issues: [218] });
  assert.deepEqual(selected(sel.grep), ['inbox', 'issue', 'smoke']);
});

test('#218 a suite tag is anchored: @screen-run never selects @screen-run-pull-requests', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['fronts/build/views/run/run-view.js'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['run']);
  assert.deepEqual(selected(sel.grep), ['run', 'smoke']);
});

test('#218 a Windows path (backslashes) maps like its forward-slash form', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['fronts\\plan\\views\\inbox\\inbox.js'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['inbox']);
});

test('#218 a project without e2e-suites.json keeps today\'s @issue-<n>|@smoke selection', () => {
  const { selectE2e } = loadScreens();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-screens-'));
  try {
    fs.mkdirSync(path.join(dir, 'fronts', 'plan', 'views', 'inbox'), { recursive: true });
    const sel = selectE2e({ root: dir, files: ['fronts/plan/views/inbox/inbox.js'], issues: [218] });
    assert.deepEqual(suiteNames(sel), []);
    assert.deepEqual(selected(sel.grep), ['issue', 'smoke']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function git(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

test('#218 changedFiles lists the files the branch changed since its base', () => {
  const { changedFiles } = loadScreens();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-changed-'));
  try {
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.email', 'test@example.com');
    git(dir, 'config', 'user.name', 'Test');
    git(dir, 'config', 'core.autocrlf', 'false');
    fs.writeFileSync(path.join(dir, 'README.md'), 'x\n');
    fs.mkdirSync(path.join(dir, 'fronts', 'plan', 'views', 'inbox'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'fronts', 'plan', 'views', 'inbox', 'old.js'), 'a\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'base');
    git(dir, 'switch', '-q', '-c', 'work');
    fs.writeFileSync(path.join(dir, 'fronts', 'plan', 'views', 'inbox', 'inbox.js'), 'b\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'change');
    const files = Array.from(changedFiles('main', dir)).sort();
    assert.deepEqual(files, ['fronts/plan/views/inbox/inbox.js']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('#218 e2e.js reads --screens <a,b>, --changed <base> and --all-lanes, and passes the rest to Playwright', () => {
  const { parseArgs } = loadE2e();
  const a = parseArgs(['--', '--screens', 'roadmap,backlog', '--grep', '@issue-218(?![0-9])|@smoke']);
  assert.deepEqual(Array.from(a.screens), ['roadmap', 'backlog']);
  assert.deepEqual(Array.from(a.args), ['--grep', '@issue-218(?![0-9])|@smoke']);
  const b = parseArgs(['--changed', 'main', '--workers=1']);
  assert.equal(b.changed, 'main');
  assert.deepEqual(Array.from(b.args), ['--workers=1']);
  const c = parseArgs(['--all-lanes']);
  assert.equal(c.allLanes, true);
  assert.deepEqual(Array.from(c.args), []);
  const d = parseArgs(['--grep', '@smoke']);
  assert.equal(d.changed === undefined || d.changed === null || d.changed === '', true, 'no --changed: no change selection');
  assert.equal(Boolean(d.allLanes), false);
});

// playwright.config.js loaded again with the lane variables set; returns the behaviour lane's grepInvert
function behaviourInvert(t, env) {
  const file = require.resolve('../playwright.config.js');
  const names = ['CRAFTORIO_E2E_SLOW', 'CRAFTORIO_E2E_WEBGL', 'CRAFTORIO_E2E_QUARANTINE'];
  const before = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  for (const m of ['log', 'info', 'warn', 'error']) t.mock.method(console, m, () => {});
  delete require.cache[file];
  for (const n of names) {
    if (env[n] === undefined) delete process.env[n];
    else process.env[n] = env[n];
  }
  try {
    const config = require(file);
    const lane = config.projects.find((p) => p.name === 'behaviour');
    const inv = lane.grepInvert;
    const list = (Array.isArray(inv) ? inv : [inv]).filter(Boolean);
    return (title) => list.some((re) => new RegExp(re.source, re.flags.replace('g', '')).test(title));
  } finally {
    delete require.cache[file];
    for (const n of names) {
      if (before[n] === undefined) delete process.env[n];
      else process.env[n] = before[n];
    }
  }
}

test('#218 playwright.config.js leaves @slow and @webgl out by default, like @quarantine', (t) => {
  const out = behaviourInvert(t, {});
  assert.equal(out('city.feature.spec.js › City › Orbit the camera @screen-city-and-quality @slow'), true);
  assert.equal(out('city.feature.spec.js › City › Draw the city @screen-city-and-quality @webgl'), true);
  assert.equal(out('header.feature.spec.js › Header › Flaky @quarantine'), true);
  assert.equal(out('inbox.feature.spec.js › Inbox › Answer @screen-inbox'), false);
});

test('#218 CRAFTORIO_E2E_SLOW=1 brings @slow back; @webgl stays out', (t) => {
  const out = behaviourInvert(t, { CRAFTORIO_E2E_SLOW: '1' });
  assert.equal(out('city.feature.spec.js › City › Orbit the camera @screen-city-and-quality @slow'), false);
  assert.equal(out('city.feature.spec.js › City › Draw the city @screen-city-and-quality @webgl'), true);
});

test('#218 CRAFTORIO_E2E_WEBGL=1 brings @webgl back; @slow stays out', (t) => {
  const out = behaviourInvert(t, { CRAFTORIO_E2E_WEBGL: '1' });
  assert.equal(out('city.feature.spec.js › City › Draw the city @screen-city-and-quality @webgl'), false);
  assert.equal(out('city.feature.spec.js › City › Orbit the camera @screen-city-and-quality @slow'), true);
});

test('#218 the slowest scenario of the baseline (city-camera.feature, 154 s) is tagged @slow', () => {
  const text = fs.readFileSync(path.join(ROOT, 'fronts', 'analyser', 'features', 'city-and-quality', 'city-camera.feature'), 'utf8');
  assert.match(text, /^\s*(@[\w-]+\s+)*@slow\b/m);
});

test('#218 the testing docs say what runs when: --changed, the slow and WebGL lanes', () => {
  const docs = ['running-and-placement.md', 'e2e-suites.md']
    .map((f) => fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'testing', f), 'utf8')).join('\n');
  assert.match(docs, /--changed/);
  assert.match(docs, /CRAFTORIO_E2E_SLOW/);
  assert.match(docs, /CRAFTORIO_E2E_WEBGL/);
  assert.match(docs, /@slow/);
});
