// #224: writing a release's notes into a scratch repository (releases.writeReleaseNotes, real and simulated),
// what the version step hands to them (writeProductVersion's `merged` titles and `changesets`, read before the
// version command consumes them) and the changeset's bump level of the product's own packages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const releases = require('../../domains/releases/releases');
const { parseChangeset, draftNotes } = require('../../domains/releases/release-notes');

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-')), 'config');
fs.writeFileSync(emptyConfig, '');
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
});
const git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

const APP = { id: 'app', folder: 'apps/desk', tag_prefix: 'v', version_command: 'bump', paths: [], changelog: ['CHANGELOG.md', 'CHANGELOG.pt-BR.md'] };
const ENGINE = { id: 'engine', folder: 'engine', tag_prefix: 'engine-v', version_command: 'bump', paths: [] };
const CHANGELOG = '---\ntranslation: CHANGELOG.pt-BR.md\n---\n\n# Changelog\n\n## [1.0.0] - 2026-11-01\n\n### Added\n- First release (#1).\n';
const CHANGELOG_PT = '---\nsource: CHANGELOG.md (English)\n---\n\n# Changelog\n\n## [1.0.0] - 2026-11-01\n\n### Adicionado\n- Primeira release (#1).\n';

function write(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
}
function commit(dir, message, files = {}) { write(dir, files); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', message); }
function repo(t, files = {}) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'release-notes-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  git(dir, 'init', '-q');
  commit(dir, 'base', {
    'apps/desk/package.json': '{"name":"desk","version":"1.0.0"}\n',
    'engine/package.json': '{"name":"motor","version":"1.0.0"}\n',
    'CHANGELOG.md': CHANGELOG,
    'CHANGELOG.pt-BR.md': CHANGELOG_PT,
    ...files,
  });
  return dir;
}
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');
const count = (text, needle) => String(text).split(needle).length - 1;
const ISSUES = [{ number: 41, title: 'Runs list sorts by start time' }];
const DATE = '2026-12-02';

// ---------- the real path ----------

test('#224 the app\'s notes go to both files, in their languages, in one commit on the run\'s branch', async (t) => {
  const dir = repo(t);
  const base = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'checkout', '-q', '--detach');
  const out = await releases.writeReleaseNotes({ dir, product: APP, version: '1.1.0', date: DATE, issues: ISSUES, branch: 'release-fix-x' });
  assert.equal(out.written, true, out.reason);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'release-fix-x');
  assert.equal(git(dir, 'rev-list', '--count', `${base}..HEAD`), '1', 'one commit');
  assert.equal(out.commit, git(dir, 'rev-parse', 'HEAD'));
  assert.deepEqual(git(dir, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort(), ['CHANGELOG.md', 'CHANGELOG.pt-BR.md']);
  assert.equal(git(dir, 'status', '--porcelain'), '', 'nothing left uncommitted');
  const en = read(dir, 'CHANGELOG.md');
  const pt = read(dir, 'CHANGELOG.pt-BR.md');
  for (const text of [en, pt]) {
    assert.equal(text.indexOf('## [1.1.0] - 2026-12-02') < text.indexOf('## [1.0.0] - 2026-11-01'), true, text);
    assert.equal(text.indexOf('## [1.1.0] - 2026-12-02') > -1, true, text);
    assert.match(text, /Runs list sorts by start time.*#41/);
  }
  // #280: an issue with no type nor changeset goes under Other
  assert.match(en, /### Other/);
  assert.match(pt, /### Outros/);
  assert.doesNotMatch(pt.slice(0, pt.indexOf('## [1.0.0]')), /### (Added|Changed|Fixed)/, 'the translation has its own headings');
});

test('#224 the engine\'s notes replace the section Changesets wrote for the same version in its CHANGELOG.md', async (t) => {
  const dir = repo(t, { 'engine/CHANGELOG.md': '# motor\n\n## 1.1.0\n\n### Minor Changes\n\n- abc1234: Faster start (#4711)\n\n## 1.0.0\n\n- First.\n' });
  const changesets = [{ file: '.changeset/fast-start-4711.md', text: '---\n"motor": minor\n---\n\nThe engine starts twice as fast.\n' }];
  const out = await releases.writeReleaseNotes({ dir, product: ENGINE, version: '1.1.0', date: DATE, issues: [{ number: 4712, title: 'Retry a run after a crash' }], changesets, branch: 'release-fix-x' });
  assert.equal(out.written, true, out.reason);
  assert.deepEqual(out.files.map((f) => f.file), ['engine/CHANGELOG.md']);
  const text = read(dir, 'engine/CHANGELOG.md');
  assert.equal(count(text, '1.1.0'), 1, `one section of 1.1.0: ${text}`);
  assert.match(text, /The engine starts twice as fast.*#4711/);
  assert.match(text, /Retry a run after a crash.*#4712/);
  assert.equal(text.includes('## 1.0.0'), true, 'the older release is kept');
  assert.equal(fs.existsSync(path.join(dir, 'CHANGELOG.pt-BR.md')) && read(dir, 'CHANGELOG.pt-BR.md') === CHANGELOG_PT, true, 'the app\'s translation is not the engine\'s');
});

test('#224 the notes writer\'s section is written when it starts with the version\'s heading, the draft otherwise', async (t) => {
  const dir = repo(t);
  const good = '## [1.1.0] - 2026-12-02\n\n> A warmer app.\n\n### Changed\n- **Runs list** sorts by start time (#41).\n';
  const out = await releases.writeReleaseNotes({ dir, product: APP, version: '1.1.0', date: DATE, issues: ISSUES, branch: 'release-fix-x', sections: { 'CHANGELOG.md': good, 'CHANGELOG.pt-BR.md': '## [9.9.9] - 2026-12-02\n\n- Errado (#41).\n' } });
  assert.equal(out.written, true, out.reason);
  assert.match(read(dir, 'CHANGELOG.md'), /> A warmer app\./);
  const pt = read(dir, 'CHANGELOG.pt-BR.md');
  assert.equal(pt.includes('9.9.9'), false, 'a section of another version is ignored');
  assert.match(pt, /## \[1\.1\.0\] - 2026-12-02/);
});

test('#224 written twice, the notes keep one section and make no second commit', async (t) => {
  const dir = repo(t);
  const args = { dir, product: APP, version: '1.1.0', date: DATE, issues: ISSUES, branch: 'release-fix-x' };
  await releases.writeReleaseNotes(args);
  const head = git(dir, 'rev-parse', 'HEAD');
  const again = await releases.writeReleaseNotes(args);
  assert.equal(again.written, false);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(count(read(dir, 'CHANGELOG.md'), '## [1.1.0]'), 1);
});

test('#224 a commit that fails leaves both changelogs as they were and nothing staged', async (t) => {
  const dir = repo(t);
  fs.writeFileSync(path.join(dir, '.git', 'index.lock'), '');
  await assert.rejects(releases.writeReleaseNotes({ dir, product: APP, version: '1.1.0', date: DATE, issues: ISSUES, branch: 'release-fix-x' }));
  fs.rmSync(path.join(dir, '.git', 'index.lock'));
  assert.equal(read(dir, 'CHANGELOG.md'), CHANGELOG);
  assert.equal(read(dir, 'CHANGELOG.pt-BR.md'), CHANGELOG_PT);
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

test('#224 a simulation writes nothing and says which files would get which section', async (t) => {
  const dir = repo(t);
  const head = git(dir, 'rev-parse', 'HEAD');
  const out = await releases.writeReleaseNotes({ dir, product: APP, version: '1.1.0', date: DATE, issues: ISSUES, mock: true, branch: 'release-fix-x' });
  assert.equal(out.written, false);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(git(dir, 'status', '--porcelain'), '');
  assert.match(out.reason, /## \[1\.1\.0\] - 2026-12-02/);
  assert.match(out.reason, /CHANGELOG\.md/);
  assert.match(out.reason, /CHANGELOG\.pt-BR\.md/);
  assert.deepEqual(out.files.map((f) => [f.file, f.language]), [['CHANGELOG.md', 'en'], ['CHANGELOG.pt-BR.md', 'pt-BR']]);
});

// ---------- what the version step hands to the notes ----------

test('#224 the version step gives the merged issues with their commit subjects as fallback titles, and the product\'s changesets', async (t) => {
  const dir = repo(t, { '.changeset/README.md': 'pending\n' });
  git(dir, 'tag', 'engine-v1.0.0');
  commit(dir, 'WIP #31: Retry a run after a crash\n\nCloses #31', { 'engine/a.js': '1\n' });
  commit(dir, '#32: Faster engine start\n\nCloses #32', { 'engine/b.js': '1\n' });
  commit(dir, 'Export a run report (#33)\n\nCloses #33', { 'engine/c.js': '1\n', '.changeset/export-33.md': '---\n"motor": minor\n---\n\nExport a run report.\n' });
  commit(dir, 'App colours (#34)\n\nCloses #34', { 'apps/desk/c.js': '1\n', '.changeset/colours-34.md': '---\n"desk": minor\n---\n\nApp colours.\n' });
  const out = await releases.writeProductVersion({ dir, product: ENGINE, version: '1.1.0', mock: true, branch: 'release-fix-x' });
  const titles = Object.fromEntries((out.merged || []).map((m) => [m.number, m.title]));
  assert.deepEqual([titles[31], titles[32], titles[33]], ['Retry a run after a crash', 'Faster engine start', 'Export a run report'], JSON.stringify(out.merged));
  assert.equal(34 in titles, false, 'the app\'s issue is not the engine\'s');
  assert.deepEqual((out.changesets || []).map((c) => c.file), ['.changeset/export-33.md']);
});

// ---------- the items ----------

test('#224 a changeset\'s bump level is the one of the product\'s packages, not the highest it names', () => {
  const text = '---\n"motor": patch\n"@acme/contract": major\n---\n\nA fix.\n';
  assert.equal(parseChangeset('.changeset/fix-5.md', text, ['motor']).level, 'patch');
  assert.equal(parseChangeset('.changeset/fix-5.md', text).level, 'major', 'without the product\'s packages: the highest');
  const section = draftNotes({ version: '1.1.0', date: DATE, changesets: [{ file: '.changeset/fix-5.md', text }], packages: ['motor'] });
  assert.match(section, /### Fixes\n- A fix \(#5\)/);
});

test('#224 two issues closed under the same title give one item with both numbers', () => {
  const section = draftNotes({ version: '1.1.0', date: DATE, issues: [{ number: 7, title: 'Faster start' }, { number: 8, title: 'Faster start' }] });
  const items = section.split('\n').filter((l) => l.startsWith('- '));
  assert.equal(items.length, 1, section);
  assert.match(items[0], /#7/);
  assert.match(items[0], /#8/);
});
