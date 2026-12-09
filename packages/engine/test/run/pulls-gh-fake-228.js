// #228 test helper (not a test: no *.test.js suffix): a fake `gh` for the PRs screen's review threads, reviews and
// review actions (pulls:detail's threads / reviews, the write channels of service/channels/pulls.js, the review draft).
// It stands in for both of the host's seams: `reader(cli, args)` (host.readPrJson: resolves the parsed JSON or
// rejects) and `runner(cli, args)` (host.runPrCommand: resolves { exit_code, output }). Every call of either is
// recorded in `calls` ({ via: 'reader' | 'runner', args, sent }); `writes()` lists the ones that change the PR:
//   - `gh api graphql` whose query is a `mutation` (addPullRequestReviewThreadReply, resolveReviewThread,
//     unresolveReviewThread, addPullRequestReview…),
//   - `gh api … -X|--method POST|PUT|PATCH|DELETE`, or `gh api … --input <file>`,
//   - `gh pr comment …` / `gh pr review …`.
// `sent` is the call's args joined by spaces, plus the content of the file given with `--input <file>` (read at call
// time: a request body written to a file is seen too).
// Reads: `gh pr view <n|url> --json a,b` answers those fields of PR 11 (a run's) or PR 14 (no run's); `gh api graphql`
// whose query asks `reviewThreads` answers the PR's threads as GitHub does
// ({ data: { repository: { pullRequest: { reviewThreads: { nodes, pageInfo } } } } }, the PR's number from `-F n=…`
// or from `pullRequest(number:N)` in the query); `gh pr list` answers both PRs; any other read {}.
// fakeGh({ denied: '<gh error text>' }): every write fails with that text (the runner: exit_code 1 and the text as
// output; the reader: rejects with it); the reads still answer.
// #317 fakeGh({ viewer: '<login>' }): `gh api user` answers that signed-in account ({ login }; {} without it).
const fs = require('fs');

const REPO = 'https://github.com/acme/shop';
const urlOf = (n) => `${REPO}/pull/${n}`;
const at = (hhmm) => `2026-11-20T${hhmm}:00Z`;

// the reply a run leaves on a thread it fixed (run-pr.js replyToFixed's text, fix round 1, commit bbb2222)
const AGENT_REPLY = 'Addressed in bbb2222 by an AI agent (craftorio), at the repository owner\'s request. Resolving this thread is left to the reviewer.';

const comment = (id, login, body, hhmm) => ({ id, databaseId: Number(id.replace(/\D/g, '')) || 1, author: { login }, body, url: `${REPO}/pull/11#discussion_r${id}`, createdAt: at(hhmm) });
const nodes = (list) => ({ nodes: list, pageInfo: { hasNextPage: false, endCursor: null }, totalCount: list.length });

// PR 11's threads: T1 open (bob asks, the run's fix round 1 answers, bob thanks), T2 resolved (ana asks, eduardo answers)
const THREADS = {
  11: [
    { id: 'PRRT_T1', isResolved: false, path: 'src/count.js', line: 12, comments: nodes([
      comment('PRRC_c1', 'bob', 'Rename this to itemCount.', '11:00'),
      comment('PRRC_c2', 'eduardo', AGENT_REPLY, '11:21'),
      comment('PRRC_c3', 'bob', 'Thanks, looks right.', '11:30'),
    ]) },
    { id: 'PRRT_T2', isResolved: true, path: 'src/badge.js', line: 4, comments: nodes([
      comment('PRRC_c4', 'ana', 'Missing a null check.', '10:40'),
      comment('PRRC_c5', 'eduardo', 'Added it.', '10:45'),
    ]) },
  ],
  // PR 14 (no run opened it): a comment with the same text as a run's reply is no agent's answer here
  14: [
    { id: 'PRRT_T3', isResolved: false, path: 'package.json', line: 7, comments: nodes([
      comment('PRRC_c6', 'carol', 'Is this bump safe?', '09:10'),
      comment('PRRC_c7', 'eduardo', AGENT_REPLY, '09:20'),
    ]) },
  ],
};

const review = (id, login, state, body, hhmm) => ({ id, author: { login }, authorAssociation: 'MEMBER', state, body, submittedAt: at(hhmm), includesCreatedEdit: false, reactionGroups: [], commit: { oid: 'bbb2222' } });
const PR11 = {
  number: 11, title: 'Fix the PRs count', url: urlOf(11), state: 'OPEN', isDraft: false, author: { login: 'eduardo', is_bot: false },
  body: 'Closes #902.', labels: [], createdAt: at('10:20'), updatedAt: at('12:00'), headRefName: 'feat-11', baseRefName: 'main',
  headRefOid: 'bbb2222', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: 'APPROVED',
  commits: [], comments: [], reviewRequests: [], statusCheckRollup: [],
  reviews: [review('PRR_R1', 'bob', 'CHANGES_REQUESTED', 'Please rename the counter.', '11:00'), review('PRR_R2', 'ana', 'APPROVED', 'Looks good.', '12:00')],
  latestReviews: [review('PRR_R1', 'bob', 'CHANGES_REQUESTED', 'Please rename the counter.', '11:00'), review('PRR_R2', 'ana', 'APPROVED', 'Looks good.', '12:00')],
};
const PR14 = {
  number: 14, title: 'Bump electron', url: urlOf(14), state: 'OPEN', isDraft: false, author: { login: 'app/dependabot', is_bot: true },
  body: 'Bumps electron.', labels: [], createdAt: at('09:00'), updatedAt: at('09:30'), headRefName: 'dependabot/npm/electron', baseRefName: 'main',
  headRefOid: 'ddd4444', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: '',
  commits: [], comments: [], reviewRequests: [], statusCheckRollup: [], reviews: [], latestReviews: [],
};
const PULLS = [PR11, PR14];

const numberOf = (ref) => Number((/(\d+)\/?$/.exec(String(ref || '')) || [])[1]);
const queryOf = (args) => String(args.find((a) => String(a).startsWith('query=')) || '');

function isWrite(args) {
  const a = args.map(String);
  if (a[0] === 'pr' && ['comment', 'review'].includes(a[1])) return true;
  if (a[0] !== 'api') return false;
  if (/^query=\s*mutation\b/.test(queryOf(a))) return true;
  if (a.includes('--input')) return true;
  const m = a.findIndex((x) => x === '-X' || x === '--method');
  if (m >= 0 && /^(POST|PUT|PATCH|DELETE)$/i.test(a[m + 1] || '')) return true;
  return a.some((x) => /^--method=(POST|PUT|PATCH|DELETE)$/i.test(x));
}

function sentOf(args) {
  const a = args.map(String);
  const i = a.indexOf('--input');
  let body = '';
  if (i >= 0 && a[i + 1] && a[i + 1] !== '-') { try { body = fs.readFileSync(a[i + 1], 'utf8'); } catch { body = ''; } }
  return [a.join(' '), body].filter(Boolean).join('\n');
}

function read(args, viewer = null) {
  const a = args.map(String);
  if (a[0] === 'api' && a[1] === 'user') return viewer ? { login: viewer } : {};
  if (a[0] === 'pr' && a[1] === 'view') {
    const pr = PULLS.find((p) => p.number === numberOf(a[2]));
    if (!pr) throw new Error(`GraphQL: Could not resolve to a PullRequest with the number of ${numberOf(a[2])}. (repository.pullRequest)`);
    const i = a.indexOf('--json');
    if (i < 0) return pr;
    return Object.fromEntries(String(a[i + 1]).split(',').filter((k) => k in pr).map((k) => [k, pr[k]]));
  }
  if (a[0] === 'pr' && a[1] === 'list') return PULLS;
  if (a[0] === 'api' && a[1] === 'graphql' && /reviewThreads/.test(queryOf(a))) {
    const fromVar = a.find((x) => /^n=\d+$/.test(x));
    const n = fromVar ? Number(fromVar.slice(2)) : Number((/pullRequest\(number:\s*(\d+)\)/.exec(queryOf(a)) || [])[1]);
    return { data: { repository: { pullRequest: { reviewThreads: nodes(THREADS[n] || []) } } } };
  }
  return {};
}

// → { reader, runner, calls, writes() }
function fakeGh({ denied = null, viewer = null } = {}) {
  const calls = [];
  const record = (via, cli, args) => {
    const call = { via, cli, args: (args || []).map(String), sent: sentOf(args || []), write: isWrite(args || []) };
    calls.push(call);
    return call;
  };
  const reader = async (cli, args = []) => {
    const call = record('reader', cli, args);
    if (call.write) {
      if (denied) throw new Error(`${cli}: ${denied}`);
      return {};
    }
    return read(args, viewer);
  };
  const runner = async (cli, args = []) => {
    const call = record('runner', cli, args);
    if (call.write) return denied ? { exit_code: 1, output: denied } : { exit_code: 0, output: '{}' };
    try { return { exit_code: 0, output: JSON.stringify(read(args, viewer)) }; } catch (e) { return { exit_code: 1, output: e.message }; }
  };
  return { reader, runner, calls, writes: () => calls.filter((c) => c.write) };
}

module.exports = { AGENT_REPLY, REPO, at, fakeGh, urlOf };
