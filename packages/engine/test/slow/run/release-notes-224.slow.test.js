// #224: a simulated release run goes version → notes → suites → Ship gate and says what its notes would
// write. Acceptance tests written before the code. Whole simulated runs of workflows/release.yaml on a
// scratch repository with two products (the app declares `changelog: [CHANGELOG.md, CHANGELOG.pt-BR.md]`,
// the engine none: its folder's CHANGELOG.md) and a local bare `origin`; nothing may be written or pushed.
// What the notes step is told or says (its prompt, its log, its answer) is read from the run's events
// between the end of `version` and the start of `unit`, whatever does the work (an agent, a script or both).
// The notes step answers `notes`, the section it wrote (in simulation: would write); the Ship gate shows it.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { WorkflowRun } = require('../../../engine/workflow');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';
const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-')), 'config');
fs.writeFileSync(emptyConfig, '');
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
});

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', '..', 'workflows', 'release.yaml');
const LIMIT = { timeout: 120000 };

const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
const MANIFEST = [
  'version: 1', 'products:',
  '  - id: desk-app', '    folder: apps/desk', '    tag_prefix: "v"', '    version_command: node bump.js apps/desk',
  '    changelog: [CHANGELOG.md, CHANGELOG.pt-BR.md]',
  '  - id: engine', '    folder: engine', '    tag_prefix: "engine-v"', '    version_command: node bump.js engine',
  '',
].join('\n');
const changeset = (name, line) => `---\n"${name}": minor\n---\n\n${line}\n`;
const CHANGELOG = '---\ntranslation: CHANGELOG.pt-BR.md\n---\n\n# Changelog\n\n## [1.0.0] - 2026-11-01\n\n### Added\n- First release (#1).\n';
const CHANGELOG_PT = '---\nsource: CHANGELOG.md (English)\n---\n\n# Changelog\n\n## [1.0.0] - 2026-11-01\n\n### Adicionado\n- Primeira release (#1).\n';

// origin (bare) + repo: both products at 1.0.0 and tagged, then work merged in each since
function project(t) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'release-224-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
  const f = { tmp, origin: path.join(tmp, 'origin.git'), repo: path.join(tmp, 'repo') };
  git(tmp, 'init', '-q', '--bare', f.origin);
  git(tmp, 'clone', '-q', f.origin, f.repo);
  git(f.repo, 'checkout', '-q', '-b', 'main');
  const commit = (message, changes) => {
    for (const [name, text] of Object.entries(changes)) {
      fs.mkdirSync(path.dirname(path.join(f.repo, name)), { recursive: true });
      fs.writeFileSync(path.join(f.repo, name), text);
    }
    git(f.repo, 'add', '-A');
    git(f.repo, 'commit', '-q', '-m', message);
  };
  commit('base', {
    '.craftorio/project.yaml': MANIFEST,
    'bump.js': '// a simulation never runs it\n',
    'check.js': '\n',
    'package.json': json({ name: 'mono', private: true, version: '1.0.0' }),
    'apps/desk/package.json': json({ name: 'desk', version: '1.0.0' }),
    'engine/package.json': json({ name: 'motor', version: '1.0.0' }),
    'engine/CHANGELOG.md': '# motor\n\n## 1.0.0\n',
    'CHANGELOG.md': CHANGELOG,
    'CHANGELOG.pt-BR.md': CHANGELOG_PT,
    '.changeset/README.txt': 'pending changes\n',
  });
  git(f.repo, 'tag', 'v1.0.0');
  git(f.repo, 'tag', 'engine-v1.0.0');
  commit('A warmer theme (#4701)\n\nCloses #4701', { 'apps/desk/theme.js': '1\n', '.changeset/warm-theme-4701.md': changeset('desk', 'A warmer theme for the dark mode.') });
  commit('Runs list sorts by start time (#4702)\n\nCloses #4702', { 'apps/desk/runs.js': '1\n' });
  commit('Faster engine start (#4711)\n\nCloses #4711', { 'engine/fast.js': '1\n', '.changeset/fast-start-4711.md': changeset('motor', 'The engine starts twice as fast.') });
  commit('Retry a run after a crash (#4712)\n\nCloses #4712', { 'engine/retry.js': '1\n' });
  git(f.repo, 'push', '-q', 'origin', 'main', 'v1.0.0', 'engine-v1.0.0');
  return f;
}

// refs and files of both repositories, to prove that a simulated run left them alone
const snapshot = (f) => JSON.stringify([
  git(f.origin, 'for-each-ref'), git(f.repo, 'for-each-ref'), git(f.repo, 'rev-parse', 'HEAD'), git(f.repo, 'status', '--porcelain', '--untracked-files=all'),
]);

async function simulatedRelease(f, product) {
  const run = new WorkflowRun({
    file: WORKFLOW,
    inputs: { task: 'Release', repo_path: f.repo, base_branch: 'main', unit_command: 'node check.js', e2e_suite: 'skip', product, version: '1.1.0' },
    runsDir: path.join(f.tmp, 'runs'),
    mock: true,
    mockSequences: { suite: { unit: ['pass'] } },
  });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type !== 'approval.requested') return;
    const answer = ev.step_id === 'ship' ? 'ship' : (ev.choices?.at(-1)?.id ?? false);
    setImmediate(() => run.resolveApproval(ev.approval_id, answer, 'user', ''));
  });
  await run.start().catch(() => {});
  const started = events.filter((e) => e.type === 'step.started').map((e) => e.step_id);
  const versionEnd = events.findIndex((e) => e.type === 'step.finished' && e.step_id === 'version');
  const unitStart = events.findIndex((e) => e.type === 'step.started' && e.step_id === 'unit');
  const ship = events.find((e) => e.type === 'approval.requested' && e.step_id === 'ship');
  const notesOut = events.find((e) => e.type === 'step.finished' && e.step_id === 'notes')?.output;
  return {
    status: run.status,
    error: events.find((e) => e.type === 'workflow.finished')?.error,
    started,
    // everything the run said or asked between `version` and the suites
    notesText: versionEnd >= 0 && unitStart > versionEnd ? events.slice(versionEnd + 1, unitStart).map((e) => JSON.stringify(e)).join('\n') : '',
    gate: ship ? [ship.message, ship.report, ship.summary].filter(Boolean).map(String).join('\n') : '',
    notes: notesOut && typeof notesOut === 'object' ? notesOut.notes : undefined,
  };
}
const why = (r) => `status ${r.status}, steps ${r.started.join(' > ')}, error ${r.error}`;

test('#224 a simulated release of the app goes version → notes → suites → Ship gate, writes nothing and says which files and items its notes would have', LIMIT, async (t) => {
  const f = project(t);
  const before = snapshot(f);
  const r = await simulatedRelease(f, 'desk-app');
  assert.equal(r.status, 'success', why(r));
  assert.deepEqual(r.started.slice(0, 3), ['version', 'notes', 'unit'], why(r));
  assert.equal(r.started.includes('ship'), true, why(r));
  assert.equal(snapshot(f), before, 'both repositories are as they were');
  for (const s of ['1.1.0', 'CHANGELOG.md', 'CHANGELOG.pt-BR.md', 'A warmer theme for the dark mode', '#4701', 'Runs list sorts by start time', '#4702']) {
    assert.equal(r.notesText.includes(s), true, `the notes step is told or says "${s}"`);
  }
  assert.equal(r.notesText.includes('The engine starts twice as fast'), false, 'the engine\'s changeset is not the app\'s');
  assert.equal(r.notesText.includes('#4712'), false, 'the engine\'s issue is not the app\'s');
});

test('#224 a simulated release of the engine: its notes go to the engine\'s own CHANGELOG.md, with the issue that had no changeset', LIMIT, async (t) => {
  const f = project(t);
  const r = await simulatedRelease(f, 'engine');
  assert.equal(r.status, 'success', why(r));
  assert.deepEqual(r.started.slice(0, 3), ['version', 'notes', 'unit'], why(r));
  for (const s of ['engine/CHANGELOG.md', 'The engine starts twice as fast', '#4711', 'Retry a run after a crash', '#4712']) {
    assert.equal(r.notesText.includes(s), true, `the notes step is told or says "${s}"`);
  }
  assert.equal(r.notesText.includes('CHANGELOG.pt-BR.md'), false, 'the engine has no translated changelog');
  assert.equal(r.notesText.includes('A warmer theme for the dark mode'), false, 'the app\'s changeset is not the engine\'s');
});

test('#224 the Ship gate shows the notes and still says which merged issues had no changeset', LIMIT, async (t) => {
  const f = project(t);
  const r = await simulatedRelease(f, 'engine');
  assert.equal(r.status, 'success', why(r));
  assert.equal(typeof r.notes === 'string' && r.notes.trim().length > 0, true, 'the notes step answers its notes');
  assert.equal(r.gate.includes(r.notes.trim()), true, `the Ship gate shows the notes: ${r.gate}`);
  assert.match(r.gate, /changeset[\s\S]{0,300}#4712\b/i, 'the issue with no changeset is named as such');
  assert.doesNotMatch(r.gate, /not in its changelog/, 'an issue with no changeset is in the notes now');
});
