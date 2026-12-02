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
  roadmapStages: 'roadmap-stage-actions.feature.spec.js › Roadmap › Undo a removal @screen-roadmap-stage-actions',
  runChat: 'run-chat.feature.spec.js › Run chat › Send a message @screen-run-chat',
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

// #221: the roadmap suite is split into sub-suites; an engine file of one of them selects that sub-suite only.
test('#218 a roadmap engine file selects its roadmap sub-suite plus the smoke set', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['packages/engine/domains/roadmap/roadmap-undo.js'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['roadmap-stage-actions']);
  assert.deepEqual(selected(sel.grep), ['roadmapStages', 'smoke']);
});

test('#218 the chosen suite names the changed files that matched it (the log says why)', () => {
  const { selectE2e } = loadScreens();
  const file = 'packages/engine/domains/roadmap/roadmap-undo.js';
  const sel = selectE2e({ root: ROOT, files: [file, 'README.md'], issues: [] });
  const roadmap = sel.suites.find((s) => s.suite === 'roadmap-stage-actions');
  assert.ok(roadmap, 'the roadmap stage actions sub-suite is chosen');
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
  assert.deepEqual(suiteNames(sel), ['backlog-board', 'roadmap-board', 'roadmap-findings', 'roadmap-items', 'roadmap-releases', 'roadmap-stage-actions', 'roadmap-states']);
});

test('#218 the issue\'s own scenarios stay selected, anchored (@issue-218 never selects @issue-2180)', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['fronts/plan/views/inbox/inbox.js'], issues: [218] });
  assert.deepEqual(selected(sel.grep), ['inbox', 'issue', 'smoke']);
});

test('#218 a suite tag is anchored: @screen-run-chat never selects @screen-run or @screen-run-pull-requests', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, files: ['fronts/build/views/runchat/runchat.js'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['run-chat']);
  assert.deepEqual(selected(sel.grep), ['runChat', 'smoke']);
});

test('#221 --screens with the name of a split suite selects all of its sub-suites', () => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: ROOT, screens: ['roadmap'] });
  assert.deepEqual(suiteNames(sel), ['roadmap-board', 'roadmap-findings', 'roadmap-items', 'roadmap-releases', 'roadmap-stage-actions', 'roadmap-states']);
  assert.deepEqual(Array.from(sel.suites.flatMap((s) => s.files)), []);
  const run = selectE2e({ root: ROOT, screens: ['run'] });
  assert.deepEqual(suiteNames(run), ['run-3d', 'run-chat', 'run-gates', 'run-start'], 'the run\'s sub-suites, never run-pull-requests');
});

test('#221 --screens with the name of a sub-suite selects only that one, and an unknown name selects nothing', () => {
  const { selectE2e, screenSuites } = loadScreens();
  const sel = selectE2e({ root: ROOT, screens: ['run-chat'] });
  assert.deepEqual(suiteNames(sel), ['run-chat']);
  assert.deepEqual(selected(sel.grep), ['runChat', 'smoke']);
  assert.deepEqual(suiteNames(selectE2e({ root: ROOT, screens: ['no-such-screen'] })), []);
  const known = JSON.parse(fs.readFileSync(path.join(ROOT, 'e2e-suites.json'), 'utf8')).suites;
  assert.deepEqual(Array.from(screenSuites(known, 'settings')), ['settings-agents', 'settings-connection', 'settings-execution', 'settings-general']);
  assert.deepEqual(Array.from(screenSuites(known, 'backlog')), ['backlog-board', 'backlog-local'], 'split by #223');
  assert.deepEqual(Array.from(screenSuites(known, 'inbox')), ['inbox']);
  assert.deepEqual(Array.from(screenSuites(known, 'no-such-screen')), []);
});

test('#221 e2e.js --screens still refuses a name that is neither a suite nor a split suite (before Playwright starts)', () => {
  let err = null;
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'e2e.js'), '--screens', 'roadmap,no-such-screen'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
  } catch (e) { err = e; }
  assert.equal(err === null, false, 'the command fails');
  assert.equal(err.status, 2);
  assert.match(String(err.stderr), /--screens names no suite of e2e-suites\.json: no-such-screen$/m);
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

// #223: @quarantine left the config (no scenario carries it any more)
test('#218 playwright.config.js leaves @slow and @webgl out by default', (t) => {
  const out = behaviourInvert(t, {});
  assert.equal(out('city.feature.spec.js › City › Orbit the camera @screen-city-and-quality @slow'), true);
  assert.equal(out('city.feature.spec.js › City › Draw the city @screen-city-and-quality @webgl'), true);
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
  const text = fs.readFileSync(path.join(ROOT, 'fronts', 'analyser', 'features', 'city-and-quality', 'city', 'city-camera.feature'), 'utf8');
  assert.match(text, /^\s*(@[\w-]+\s+)*@slow\b/m);
});

// --- review round 1: e2e.js joins the suites to the step's --grep; the log's suite size and time ---

const grepArg = (args) => {
  const i = args.findIndex((a) => a === '--grep' || a.startsWith('--grep='));
  assert.notEqual(i, -1, `a --grep is passed (got ${JSON.stringify(args)})`);
  return args[i].startsWith('--grep=') ? args[i].slice('--grep='.length) : args[i + 1];
};

test('#218 withSuites joins the chosen suites to the step\'s --grep (issue and smoke kept)', () => {
  const { withSuites } = loadE2e();
  const out = withSuites(['--grep', '@issue-218(?![0-9])|@smoke', '--workers=1'], ['roadmap']);
  assert.deepEqual(selected(grepArg(out)), ['issue', 'roadmap', 'smoke']);
  assert.equal(out.includes('--workers=1'), true, 'the other arguments are kept');
});

test('#218 withSuites joins a --grep=<pattern> argument too', () => {
  const { withSuites } = loadE2e();
  const out = withSuites(['--grep=@smoke'], ['inbox', 'releases']);
  assert.deepEqual(selected(grepArg(out)), ['inbox', 'releases', 'smoke']);
});

test('#218 withSuites with no --grep and no suite runs the smoke set, never the whole suite', () => {
  const { withSuites } = loadE2e();
  assert.deepEqual(selected(grepArg(withSuites([], []))), ['smoke']);
  assert.deepEqual(selected(grepArg(withSuites(['--grep', '@smoke'], []))), ['smoke']);
});

const FIX_SUITES = { suites: [
  { front: 'build', suite: 'alpha', folder: 'features/alpha', sources: ['fronts/build/alpha/**'] },
  { front: 'plan', suite: 'beta', folder: 'features/beta', sources: ['fronts/plan/beta/**'] },
] };
const FEATURE = (name, n) => `Feature: ${name}\n\n${Array.from({ length: n }, (_, i) => `  Scenario: ${name} ${i + 1}\n    Given the app is open\n`).join('\n')}`;
const specOf = (file, title, duration) => ({ title, file, tests: [{ projectName: 'behaviour', results: [{ status: 'passed', duration, steps: [{ title: 'Given the app is open', duration: 1000 }] }] }] });
const fileSuite = (file, title, specs) => ({ title: file, file, specs: [], suites: [{ title, file, suites: [], specs }] });

function sizesFixture(t, results) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-sizes-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'fixture', private: true, workspaces: [] }));
  write('e2e-suites.json', JSON.stringify(FIX_SUITES));
  write('features/alpha/alpha.feature', FEATURE('Alpha', 3));
  write('features/beta/beta.feature', FEATURE('Beta', 2));
  write('features/steps/fixture.steps.js', "const { Given } = require('./fixtures');\nGiven('the app is open', async () => {});\n");
  if (results) write('.test-output/e2e/results.json', JSON.stringify(results));
  return root;
}

test('#218 a changed feature file selects the suite whose folder holds it', (t) => {
  const { selectE2e } = loadScreens();
  const sel = selectE2e({ root: sizesFixture(t), files: ['features/beta/beta.feature'], issues: [] });
  assert.deepEqual(suiteNames(sel), ['beta']);
});

test('#218 suiteSizes counts each suite\'s scenarios; the time is null without a results.json', (t) => {
  const { suiteSizes } = loadScreens();
  const sizes = suiteSizes(sizesFixture(t), ['alpha', 'beta']);
  assert.deepEqual(JSON.parse(JSON.stringify(sizes)), { alpha: { scenarios: 3, ms: null }, beta: { scenarios: 2, ms: null } });
});

test('#218 suiteSizes reads each suite\'s time from results.json; a suite the results do not cover stays null', (t) => {
  const { suiteSizes } = loadScreens();
  const results = { suites: [fileSuite('features/alpha/alpha.feature.spec.js', 'Alpha', [
    specOf('features/alpha/alpha.feature.spec.js', 'Alpha 1', 10000),
    specOf('features/alpha/alpha.feature.spec.js', 'Alpha 2', 6000),
    specOf('features/alpha/alpha.feature.spec.js', 'Alpha 3', 2000),
  ])] };
  const sizes = suiteSizes(sizesFixture(t, results), ['alpha', 'beta']);
  assert.equal(sizes.alpha.scenarios, 3);
  assert.equal(sizes.alpha.ms, 18000);
  assert.equal(sizes.beta.scenarios, 2);
  assert.equal(sizes.beta.ms, null);
});

test('#218 suiteSizes with a broken results.json still counts the scenarios', (t) => {
  const { suiteSizes } = loadScreens();
  const root = sizesFixture(t);
  fs.mkdirSync(path.join(root, '.test-output', 'e2e'), { recursive: true });
  fs.writeFileSync(path.join(root, '.test-output', 'e2e', 'results.json'), '{ not json');
  const sizes = suiteSizes(root, ['alpha']);
  assert.equal(sizes.alpha.scenarios, 3);
  assert.equal(sizes.alpha.ms, null);
});

test('#218 suiteLines: each suite with the files that matched it, its size and time (or not measured)', () => {
  const { suiteLines } = loadScreens();
  const lines = suiteLines(
    [{ suite: 'alpha', files: ['fronts/build/alpha/a.js', 'fronts/build/alpha/b.js'] }, { suite: 'beta', files: [] }],
    { alpha: { scenarios: 3, ms: 18000 }, beta: { scenarios: 2, ms: null } },
  );
  assert.equal(lines.length, 2);
  assert.match(lines[0], /@screen-alpha/);
  assert.match(lines[0], /fronts\/build\/alpha\/a\.js, fronts\/build\/alpha\/b\.js/);
  assert.match(lines[0], /\b3 scenarios\b/);
  assert.match(lines[0], /0\.3 min/);
  assert.match(lines[1], /@screen-beta/);
  assert.match(lines[1], /\b2 scenarios\b/);
  assert.match(lines[1], /not measured/);
});

test('#218 suiteLines with no suite says the run executes the smoke set only', () => {
  const { suiteLines } = loadScreens();
  const lines = suiteLines([], {});
  assert.equal(lines.length, 1);
  assert.match(lines[0], /smoke only/);
});

test('#218 changedFiles throws on a base the checkout cannot read (e2e.js turns it into a warning)', () => {
  const { changedFiles } = loadScreens();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-badbase-'));
  try {
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.email', 'test@example.com');
    git(dir, 'config', 'user.name', 'Test');
    fs.writeFileSync(path.join(dir, 'README.md'), 'x\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'base');
    assert.throws(() => changedFiles('no-such-base-218', dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('#218 the testing docs say what runs when: --changed, the slow and WebGL lanes', () => {
  const docs = ['running-and-placement.md', 'e2e-suites.md']
    .map((f) => fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'testing', f), 'utf8')).join('\n');
  assert.match(docs, /--changed/);
  assert.match(docs, /CRAFTORIO_E2E_SLOW/);
  assert.match(docs, /CRAFTORIO_E2E_WEBGL/);
  assert.match(docs, /@slow/);
});
