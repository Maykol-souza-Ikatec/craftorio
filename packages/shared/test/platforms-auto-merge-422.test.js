// #422 auto-merge a green PR/MR: the platform adapters' commands (packages/shared/platforms/github.js, gitlab.js).
// Acceptance tests, written before the code, on the { cli, args } each adapter returns (as requestMergeCommand).
//
// The interface these tests assume (new adapter methods; `t` is the adapter's parseTargetUrl result { host, repo, id }):
//   autoMergeCommand(t, { method = 'squash', native = false } = {}) → { cli, args }
//     GitHub: `gh pr merge <n> --repo <host>/<repo> --squash|--merge|--rebase`, `--auto` only when native, never --admin.
//     GitLab: `glab mr merge <iid> --repo https://<host>/<repo> --yes`, `--squash` for squash, `--rebase` for rebase,
//             neither for merge, `--auto-merge` only when native.
//     An unknown method is a squash.
//   cancelAutoMergeCommand(t) → { cli, args }
//     GitHub: `gh pr merge <n> --repo ... --disable-auto`.
//     GitLab: `glab api ... projects/<path>/merge_requests/<iid>/cancel_merge_when_pipeline_succeeds -X POST`.
const test = require('node:test');
const assert = require('node:assert/strict');

const github = () => require('../platforms/github');
const gitlab = () => require('../platforms/gitlab');

const GH = () => github().parseTargetUrl('https://github.com/acme/app/pull/42');
const GL = () => gitlab().parseTargetUrl('https://gitlab.com/acme/app/-/merge_requests/7');
const has = (c, ...flags) => flags.map((f) => !!c?.args?.includes(f));
const repoArg = (c) => String(c?.args?.[c.args.indexOf('--repo') + 1] ?? '');

// ---- GitHub ------------------------------------------------------------------------------------
test('#422 GitHub: auto-merge with squash is gh pr merge <n> --repo host/repo --squash, no --auto, no --admin', () => {
  const c = github().autoMergeCommand(GH(), { method: 'squash' });
  assert.deepEqual(
    [c.cli, c.args.slice(0, 3).join(' '), repoArg(c), ...has(c, '--squash', '--merge', '--rebase', '--auto', '--admin')],
    ['gh', 'pr merge 42', 'github.com/acme/app', true, false, false, false, false],
  );
});

test('#422 GitHub: auto-merge with method merge uses --merge only', () => {
  const c = github().autoMergeCommand(GH(), { method: 'merge' });
  assert.deepEqual(has(c, '--merge', '--squash', '--rebase'), [true, false, false]);
});

test('#422 GitHub: auto-merge with method rebase uses --rebase only', () => {
  const c = github().autoMergeCommand(GH(), { method: 'rebase' });
  assert.deepEqual(has(c, '--rebase', '--squash', '--merge'), [true, false, false]);
});

test('#422 GitHub: no method given is a squash', () => {
  const c = github().autoMergeCommand(GH());
  assert.deepEqual(has(c, '--squash', '--auto'), [true, false]);
});

test('#422 GitHub: an unknown method falls back to squash', () => {
  const c = github().autoMergeCommand(GH(), { method: 'fast-forward' });
  assert.deepEqual(has(c, '--squash', '--merge', '--rebase', 'fast-forward', '--fast-forward'), [true, false, false, false, false]);
});

test('#422 GitHub: native auto-merge adds --auto with the method, never --admin', () => {
  const c = github().autoMergeCommand(GH(), { method: 'rebase', native: true });
  assert.deepEqual([c.args.slice(0, 3).join(' '), ...has(c, '--auto', '--rebase', '--admin')], ['pr merge 42', true, true, false]);
});

test('#422 GitHub: cancelling a native auto-merge is gh pr merge <n> --disable-auto on the PR\'s repository', () => {
  const c = github().cancelAutoMergeCommand(GH());
  assert.deepEqual(
    [c.cli, c.args.slice(0, 3).join(' '), repoArg(c), ...has(c, '--disable-auto', '--auto', '--admin')],
    ['gh', 'pr merge 42', 'github.com/acme/app', true, false, false],
  );
});

// ---- GitLab ------------------------------------------------------------------------------------
test('#422 GitLab: auto-merge with squash is glab mr merge <iid> --repo https://host/repo --yes --squash', () => {
  const c = gitlab().autoMergeCommand(GL(), { method: 'squash' });
  assert.deepEqual(
    [c.cli, c.args.slice(0, 3).join(' '), repoArg(c), ...has(c, '--yes', '--squash', '--rebase', '--auto-merge')],
    ['glab', 'mr merge 7', 'https://gitlab.com/acme/app', true, true, false, false],
  );
});

test('#422 GitLab: auto-merge with method merge has neither --squash nor --rebase', () => {
  const c = gitlab().autoMergeCommand(GL(), { method: 'merge' });
  assert.deepEqual(has(c, '--yes', '--squash', '--rebase'), [true, false, false]);
});

test('#422 GitLab: auto-merge with method rebase uses --rebase, not --squash', () => {
  const c = gitlab().autoMergeCommand(GL(), { method: 'rebase' });
  assert.deepEqual(has(c, '--rebase', '--squash'), [true, false]);
});

test('#422 GitLab: an unknown method falls back to squash', () => {
  const c = gitlab().autoMergeCommand(GL(), { method: 'octopus' });
  assert.deepEqual(has(c, '--squash', '--rebase', 'octopus'), [true, false, false]);
});

test('#422 GitLab: native auto-merge adds --auto-merge (merge when the pipeline succeeds)', () => {
  const c = gitlab().autoMergeCommand(GL(), { method: 'squash', native: true });
  assert.deepEqual(has(c, '--auto-merge', '--squash', '--yes'), [true, true, true]);
});

test('#422 GitLab: a direct auto-merge has no --auto-merge', () => {
  const c = gitlab().autoMergeCommand(GL(), { method: 'squash', native: false });
  assert.deepEqual(has(c, '--auto-merge'), [false]);
});

test('#422 GitLab: cancelling a native auto-merge POSTs merge_requests/<iid>/cancel_merge_when_pipeline_succeeds through glab api', () => {
  const c = gitlab().cancelAutoMergeCommand(GL());
  const args = (c?.args || []).map(String);
  const route = args.find((a) => a.endsWith('merge_requests/7/cancel_merge_when_pipeline_succeeds')) || '';
  const x = args.indexOf('-X');
  assert.deepEqual([c.cli, args[0], route !== '', x >= 0 ? args[x + 1] : null], ['glab', 'api', true, 'POST']);
});
