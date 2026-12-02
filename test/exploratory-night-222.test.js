// scripts/exploratory/night.js (#222): the night run of the exploratory suite never blocks and files one issue
// (or comments on the open one) when red; gh is faked, nothing leaves the machine.
const test = require('node:test');
const assert = require('node:assert/strict');
const { TITLE, fileIssue, isRed, issueBody, parseArgs } = require('../scripts/exploratory/night');

const ROWS = { C1: { passed: 1, failed: 0, skipped: 0 }, P4: { passed: 0, failed: 1, skipped: 0 } };

// a fake gh: answers per subcommand, records the calls
function fakeGh(answers) {
  const calls = [];
  const exec = (cmd, args) => {
    calls.push([cmd, ...args]);
    return answers[`${args[0]} ${args[1]}`] || { status: 0, stdout: '' };
  };
  return { calls, exec };
}

test('a night is red when a code failed or the suite did not exit 0 (#222)', () => {
  assert.equal(isRed(0, { C1: ROWS.C1 }), false);
  assert.equal(isRed(0, ROWS), true);
  assert.equal(isRed(1, {}), true);
});

test('the issue body names the failed codes and carries the table (#222)', () => {
  const body = issueBody({ rows: ROWS, exitCode: 1, date: '2026-12-02' });
  assert.match(body, /2026-12-02/);
  assert.match(body, /Failed codes: P4\./);
  assert.match(body, /\| P4 \| 0 \| 1 \| 0 \|/);
  assert.match(issueBody({ rows: {}, exitCode: 2, date: 'd' }), /exited with code 2/);
});

test('with no open issue of the title it creates one, labelled bug (#222)', () => {
  const gh = fakeGh({ 'issue list': { status: 0, stdout: '[]' }, 'issue create': { status: 0, stdout: 'https://x/1\n' } });
  const r = fileIssue({ bodyFile: 'b.md', repo: 'o/r', exec: gh.exec });
  assert.deepEqual(r, { action: 'created', url: 'https://x/1' });
  const create = gh.calls.find((c) => c[2] === 'create');
  assert.ok(create.includes(TITLE) && create.includes('bug') && create.includes('o/r'));
});

test('an open issue of the same title gets a comment instead of a new issue (#222)', () => {
  const gh = fakeGh({ 'issue list': { status: 0, stdout: JSON.stringify([{ number: 9, title: TITLE }]) } });
  assert.deepEqual(fileIssue({ bodyFile: 'b.md', exec: gh.exec }), { action: 'commented', number: 9 });
  assert.ok(!gh.calls.some((c) => c[2] === 'create'));
});

test('a failing gh files nothing and says why, never throws (#222)', () => {
  const gh = fakeGh({ 'issue list': { status: 1, stderr: 'not logged in' } });
  assert.deepEqual(fileIssue({ bodyFile: 'b.md', exec: gh.exec }), { action: 'none', error: 'not logged in' });
});

test('--repo and --dry-run are read from the command line (#222)', () => {
  assert.deepEqual(parseArgs(['--repo', 'o/r', '--dry-run']), { repo: 'o/r', dryRun: true });
  assert.deepEqual(parseArgs([]), { repo: null, dryRun: false });
});
