// #227 internals of domains/run/pull-files.js's platform reads: an empty line inside a hunk, commitEntry, the files
// read page by page, the gh processes bounded per call, a failed files read (changesError, the commits kept), a CI
// read that fails (unknown) and a commit without statuses (passed).
const test = require('node:test');
const assert = require('node:assert/strict');
const github = require('@craftorio/shared/platforms/github');
const { commitEntry, hunksOf, readPullChanges } = require('../../domains/run/pull-files');

const T = { platform: github.short, kind: 'pr', repo: 'acme/shop', id: 11, host: 'github.com' };
const sha = (i) => String(i).padStart(2, '0').repeat(20);
const commit = (i) => ({ oid: sha(i), messageHeadline: `commit ${i}`, committedDate: `2026-11-20T10:${String(i).padStart(2, '0')}:00Z`, authors: [{ login: 'app/dependabot' }] });
const quiet = (t) => t.mock.method(console, 'warn', () => {});

test('#227 hunksOf counts an empty line inside a hunk as context (parsePatch\'s rule), not the trailing newline', () => {
  const patch = '@@ -1,3 +1,3 @@\n a\n\n-b\n+c\n';
  assert.deepEqual(hunksOf(patch)[0].lines, [
    { kind: 'context', old: 1, new: 1, text: 'a' },
    { kind: 'context', old: 2, new: 2, text: '' },
    { kind: 'del', old: 3, new: null, text: 'b' },
    { kind: 'add', old: null, new: 3, text: 'c' },
  ]);
});

test('#227 commitEntry reads a gh pr view commit: 7-char sha, headline, author through actorOf, committed date first', () => {
  assert.deepEqual(commitEntry(commit(3), (l) => l.replace(/^app\//, '')), { sha: sha(3).slice(0, 7), message: 'commit 3', author: 'dependabot', at: '2026-11-20T10:03:00Z' });
  assert.deepEqual(commitEntry({ oid: 'abc', authoredDate: 'x', authors: [{ name: 'Ann' }] }), { sha: 'abc', message: '', author: 'Ann', at: 'x' });
});

test('#227 the PR\'s files are read page by page until a page is not full', async (t) => {
  quiet(t);
  const pages = [];
  const reader = async (cli, args) => {
    const route = args[args.length - 1];
    const m = /pulls\/11\/files\?per_page=100&page=(\d+)/.exec(route);
    if (m) {
      pages.push(+m[1]);
      const n = +m[1] === 1 ? 100 : 5;
      return Array.from({ length: n }, (_, i) => ({ filename: `p${m[1]}/f${i}.js`, status: 'added', additions: 1, deletions: 0 }));
    }
    return {};
  };
  const r = await readPullChanges(T, { commits: [] }, { reader, actorOf: String });
  assert.deepEqual([pages, r.files.length, r.changesError ?? null], [[1, 2], 105, null]);
});

test('#227 at most 6 gh processes run at once while a PR of 20 commits reads its CI', async (t) => {
  quiet(t);
  let running = 0;
  let most = 0;
  const reader = async () => {
    running++;
    most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 2));
    running--;
    return { check_runs: [{ status: 'completed', conclusion: 'success' }] };
  };
  const raw = { commits: Array.from({ length: 20 }, (_, i) => commit(i + 1)) };
  const r = await readPullChanges(T, raw, { reader, actorOf: String });
  assert.deepEqual([r.commits.length, r.commits.every((c) => c.ci === 'passed'), most <= 6, most > 1], [20, true, true, true]);
});

test('#227 a failed files read answers changesError and keeps the commits; a failed CI read is unknown; no statuses is passed', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const reader = async (cli, args) => {
    const route = String(args[args.length - 1]);
    if (/\/files\?/.test(route)) throw new Error('HTTP 403: API rate limit exceeded');
    if (route.includes(sha(1)) && route.endsWith('/check-runs')) throw new Error('HTTP 502');
    if (route.endsWith('/check-runs')) return { total_count: 0, check_runs: [] };
    if (route.endsWith('/status')) return { state: 'pending', statuses: [], total_count: 0 };
    return {};
  };
  const r = await readPullChanges(T, { commits: [commit(1), commit(2)] }, { reader, actorOf: String, readError: (e) => `why: ${e.message}` });
  assert.deepEqual(
    [r.files, r.diffs, r.changesError, r.commits.map((c) => c.ci), warned.mock.callCount() >= 2],
    [[], {}, 'why: HTTP 403: API rate limit exceeded', ['unknown', 'passed'], true],
  );
});
