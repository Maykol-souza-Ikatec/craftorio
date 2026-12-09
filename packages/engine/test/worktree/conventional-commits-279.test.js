// #279 acceptance tests (written before the code): runs write Conventional Commits messages,
// `type(scope)!: subject (#n)`. The change adds a small parser/builder in the engine, no new dependency:
// packages/engine/engine/conventional-commits.js, exporting
//   parseCommitMessage(message)        -> null when the subject does not parse, else
//                                         { type, scope, breaking, subject, issues, body, footers: [{ token, value }] }
//   buildCommitMessage({ type, scope, breaking, subject, issues, body, footers, convention })
//                                      -> the whole message (subject line, blank line, body, footers)
//   commitType({ labels, workflow })   -> the type: the issue's `type:*` label first (#277), then the
//                                         workflow's kind (feature -> feat, fix -> fix, refactor -> refactor)
//   commitScope(labels)                -> the `area:*` label's value, or null
//   commitConvention(dir)              -> 'conventional' (default) or 'free' when the project says it keeps its
//                                         own convention (`.craftorio/project.yaml` `commit_convention: free`)
//   checkCommitMessages(messages, { convention }) -> { status: 'pass'|'fail', findings: string[] }
//   checkRunCommits({ dir, base, convention })    -> the same, for the commits of base..HEAD in dir (the guard step)
// Each test loads the module itself, so the file loads before the module exists.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const load = () => require('../../engine/conventional-commits');
const fn = (name) => {
  const f = load()[name];
  assert.equal(typeof f, 'function', `packages/engine/engine/conventional-commits.js exports ${name}`);
  return f;
};

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-279-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const tmp = (t, prefix = 'cc-279-') => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};

// ---------- parser ----------

test('#279 parses type(scope): subject (#n)', () => {
  const p = fn('parseCommitMessage')('feat(releases): show imported release history (#274)');
  assert.ok(p, 'parses');
  assert.equal(p.type, 'feat');
  assert.equal(p.scope, 'releases');
  assert.equal(p.breaking, false);
  assert.equal(p.subject, 'show imported release history (#274)');
  assert.deepEqual(p.issues, [274]);
});

test('#279 parses a subject without scope and without issue', () => {
  const p = fn('parseCommitMessage')('chore: initial commit from my-site');
  assert.ok(p);
  assert.equal(p.type, 'chore');
  assert.equal(p.scope, null);
  assert.deepEqual(p.issues, []);
});

test('#279 the ! marks a breaking change, with or without scope', () => {
  const parse = fn('parseCommitMessage');
  assert.equal(parse('feat(api)!: drop the v1 endpoints (#288)').breaking, true);
  assert.equal(parse('refactor!: rename the run folder (#288)').breaking, true);
});

test('#279 a BREAKING CHANGE footer marks a breaking change and footers are read', () => {
  const p = fn('parseCommitMessage')('fix(engine): stop reading old run files (#12)\n\nOld runs were read twice.\n\nBREAKING CHANGE: runs older than 1.0 are not listed\nCloses #12\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n');
  assert.ok(p);
  assert.equal(p.breaking, true);
  assert.match(p.body, /Old runs were read twice\./);
  const tokens = p.footers.map((f) => f.token);
  assert.deepEqual(tokens, ['BREAKING CHANGE', 'Closes', 'Co-Authored-By']);
  assert.equal(p.footers[0].value, 'runs older than 1.0 are not listed');
  assert.equal(p.footers[1].value, '#12');
});

test('#279 rejects subjects that are not Conventional Commits', () => {
  const parse = fn('parseCommitMessage');
  for (const bad of [
    'Releases (#274): release candidates readable at any count', // this repository's old habit
    'Release app 1.8.1',
    'Tests for #12 (committed by the orchestrator)',
    "Merge branch 'main' into run1",
    'feat:missing space after the colon',
    'feat(): empty scope',
    'feat(releases):   ',
    ': no type',
    'Feat(releases): capitalised type',
    '',
  ]) assert.equal(parse(bad), null, `rejects ${JSON.stringify(bad)}`);
});

test('#279 rejects an unknown type', () => {
  assert.equal(fn('parseCommitMessage')('wip(engine): half done'), null);
});

test('#279 accepts every standard type', () => {
  const parse = fn('parseCommitMessage');
  for (const type of ['feat', 'fix', 'refactor', 'docs', 'test', 'chore', 'perf', 'build', 'ci', 'style', 'revert']) {
    assert.equal(parse(`${type}: something (#1)`)?.type, type, type);
  }
});

test('#279 parses a unicode subject and a CRLF message', () => {
  const p = fn('parseCommitMessage')('docs(sdlc): registra a execução — ação (#7)\r\n\r\nPor quê.\r\n');
  assert.ok(p);
  assert.equal(p.subject, 'registra a execução — ação (#7)');
  assert.deepEqual(p.issues, [7]);
});

// ---------- builder ----------

test('#279 builds type(scope): subject (#n) from the issue', () => {
  const msg = fn('buildCommitMessage')({ type: 'feat', scope: 'releases', subject: 'show imported release history', issues: [274] });
  assert.equal(msg.split('\n')[0], 'feat(releases): show imported release history (#274)');
});

test('#279 builds without scope when the issue has no area', () => {
  const msg = fn('buildCommitMessage')({ type: 'fix', scope: null, subject: 'keep the gate open', issues: [5] });
  assert.equal(msg.split('\n')[0], 'fix: keep the gate open (#5)');
});

test('#279 a breaking change adds ! and a BREAKING CHANGE footer (#288)', () => {
  const msg = fn('buildCommitMessage')({ type: 'feat', scope: 'api', breaking: 'the v1 endpoints are gone', subject: 'drop the v1 endpoints', issues: [288] });
  const lines = msg.split('\n');
  assert.equal(lines[0], 'feat(api)!: drop the v1 endpoints (#288)');
  assert.ok(lines.includes('BREAKING CHANGE: the v1 endpoints are gone'), msg);
  const p = fn('parseCommitMessage')(msg);
  assert.equal(p.breaking, true);
});

test('#279 the body and footers follow a blank line, and the result parses back', () => {
  const msg = fn('buildCommitMessage')({ type: 'refactor', scope: 'engine', subject: 'split the run machine', issues: [9], body: 'The file grew past 800 lines.', footers: [{ token: 'Closes', value: '#9' }] });
  const lines = msg.split('\n');
  assert.equal(lines[0], 'refactor(engine): split the run machine (#9)');
  assert.equal(lines[1], '');
  assert.match(msg, /\n\nThe file grew past 800 lines\.\n/);
  assert.match(msg, /\nCloses #9\s*$/);
  const p = fn('parseCommitMessage')(msg);
  assert.equal(p.type, 'refactor');
  assert.deepEqual(p.issues, [9]);
});

test('#279 several issues are all named in the subject', () => {
  const msg = fn('buildCommitMessage')({ type: 'fix', subject: 'close the stale gates', issues: [3, 4] });
  assert.equal(msg.split('\n')[0], 'fix: close the stale gates (#3, #4)');
});

test("#279 a project keeping its own convention gets no prefix (convention: 'free')", () => {
  const msg = fn('buildCommitMessage')({ type: 'feat', scope: 'releases', subject: 'Show imported release history', issues: [274], convention: 'free' });
  assert.equal(msg.split('\n')[0], 'Show imported release history (#274)');
});

// ---------- type and scope from the issue ----------

test('#279 the type comes from the issue\'s type:* label first', () => {
  const commitType = fn('commitType');
  assert.equal(commitType({ labels: ['type:fix'], workflow: 'feature' }), 'fix');
  assert.equal(commitType({ labels: [{ name: 'type:docs' }], workflow: 'feature' }), 'docs');
  assert.equal(commitType({ labels: ['type:feature'], workflow: 'fix' }), 'feat');
});

test('#279 an issue without a type uses the workflow\'s (feature -> feat, fix -> fix, refactor -> refactor)', () => {
  const commitType = fn('commitType');
  assert.equal(commitType({ labels: [], workflow: 'feature' }), 'feat');
  assert.equal(commitType({ labels: ['area:engine'], workflow: 'fix' }), 'fix');
  assert.equal(commitType({ labels: null, workflow: 'refactor' }), 'refactor');
});

test('#279 the scope comes from the area:* label, none without one', () => {
  const commitScope = fn('commitScope');
  assert.equal(commitScope(['type:feature', 'area:releases']), 'releases');
  assert.equal(commitScope([{ name: 'area:engine' }]), 'engine');
  assert.equal(commitScope(['bug']), null);
  assert.equal(commitScope([]), null);
});

// ---------- the project's own convention ----------

test('#279 a project without a convention of its own gets Conventional Commits', (t) => {
  assert.equal(fn('commitConvention')(tmp(t)), 'conventional');
});

test('#279 a commitlint config keeps Conventional Commits', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'commitlint.config.js'), "module.exports = { extends: ['@commitlint/config-conventional'] };\n");
  assert.equal(fn('commitConvention')(dir), 'conventional');
});

test('#279 a project that keeps its own convention says so in .craftorio/project.yaml', (t) => {
  const dir = tmp(t);
  fs.mkdirSync(path.join(dir, '.craftorio'));
  fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'commit_convention: free\n');
  assert.equal(fn('commitConvention')(dir), 'free');
});

// ---------- the guard ----------

test('#279 the guard passes when every message parses', () => {
  const r = fn('checkCommitMessages')(['feat(releases): show history (#274)', 'test: cover the history (#274)\n\nCo-Authored-By: x <x@x>']);
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.findings, []);
});

test('#279 the guard fails with the offending subject and the expected form', () => {
  const r = fn('checkCommitMessages')(['feat(releases): show history (#274)', 'Releases (#274): release candidates readable']);
  assert.equal(r.status, 'fail');
  assert.equal(r.findings.length, 1);
  assert.match(r.findings[0], /Releases \(#274\): release candidates readable/);
  assert.match(r.findings[0], /type\(scope\)!?: subject/);
});

test("#279 the guard lets any message through for a project keeping its own convention", () => {
  const r = fn('checkCommitMessages')(['Releases (#274): release candidates readable'], { convention: 'free' });
  assert.equal(r.status, 'pass');
});

test('#279 checkRunCommits reads the commits the run made (base..HEAD) and fails on a bad one', async (t) => {
  const dir = tmp(t);
  git(dir, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'Old habit on main, not the run\'s');
  git(dir, 'checkout', '-q', '-b', 'run1');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'b\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'feat(releases): add b (#274)');
  fs.writeFileSync(path.join(dir, 'c.txt'), 'c\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'Add c and some more');
  const r = await fn('checkRunCommits')({ dir, base: 'main' });
  assert.equal(r.status, 'fail');
  assert.equal(r.findings.length, 1, JSON.stringify(r.findings));
  assert.match(r.findings[0], /Add c and some more/);
  assert.doesNotMatch(r.findings.join('\n'), /Old habit on main/, 'commits of the base are not the run\'s');
});

test('#279 checkRunCommits passes when the run\'s commits all parse, and with no commit at all', async (t) => {
  const dir = tmp(t);
  git(dir, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'run1');
  assert.equal((await fn('checkRunCommits')({ dir, base: 'main' })).status, 'pass', 'no commit yet');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'b\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'fix: add b (#3)\n\nCloses #3');
  const r = await fn('checkRunCommits')({ dir, base: 'main' });
  assert.equal(r.status, 'pass');
  assert.deepEqual(r.findings, []);
});
