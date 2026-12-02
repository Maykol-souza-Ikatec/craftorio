// #225 test helper (not a test: no *.test.js suffix): a fake `gh` for the PRs screen's states, filters and paging
// (run-pr.js listPulls, service/areas/pulls.js, channel pulls:list). It answers `gh pr list` as the real CLI does:
// `--state open | merged | closed | all` (closed also lists the merged ones, as gh does), `--limit N` (the first N,
// newest first), `--author`, `--app` and `--search` (plain words match the title; the qualifiers is:, author:,
// -author:, review:, status: and draft: are honoured, any other one is ignored). `gh pr view` answers one PR, any
// other read (the API: rights, login) {}. The repository acme/limited answers gh's rate limit error.
// `gh pr list --json a,b` answers only those fields, as gh does (the list asks no `commits`: too heavy). `gh api
// graphql` answers, after its --jq, the commits query (`pN:pullRequest(number:N){number commits{totalCount}}` →
// [{ number, commits }]) and the totals query (`open:pullRequests(states:OPEN){totalCount}…` → { open, merged,
// closed }); fakeGh({ graphql: false }) answers {} to every GraphQL read (an older server: the list is counted).
// Fixtures of github.com/acme/shop: open 11 (a run's, ready), 12 (a run's, changes requested), 13 (a run's, CI
// running), 14 (Dependabot, lint failed), 15 (no run, draft); merged 21 (a run's), 22, 23; closed 31, 32 (Renovate).
const REPO = 'https://github.com/acme/shop';
const LIMITED_REPO = 'https://github.com/acme/limited';
const RATE_LIMIT = 'GraphQL: API rate limit exceeded for user ID 1234.';
const urlOf = (n) => `${REPO}/pull/${n}`;

const check = (name, status, conclusion) => ({ __typename: 'CheckRun', name, status, conclusion });
const ok = (name) => check(name, 'COMPLETED', 'SUCCESS');
const failed = (name) => check(name, 'COMPLETED', 'FAILURE');
const running = (name) => check(name, 'IN_PROGRESS', '');
const commits = (n) => Array.from({ length: n }, (_, i) => ({ oid: `c${i}`, messageHeadline: `commit ${i}` }));
const person = (login) => ({ login, is_bot: false });
const bot = (login) => ({ login, is_bot: true });

const gh = (number, extra = {}) => ({
  number, title: `PR ${number}`, url: urlOf(number), author: person('eduardo'), isDraft: false, state: 'OPEN',
  headRefName: `feat-${number}`, baseRefName: 'main', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
  reviewDecision: 'APPROVED', latestReviews: [{ author: { login: 'ana' }, state: 'APPROVED' }],
  statusCheckRollup: [ok('test'), ok('lint')], createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: commits(1), changedFiles: 1, additions: 1, deletions: 0, closed: false, closedAt: null, mergedAt: null, mergedBy: null,
  ...extra,
});
const merged = (number, by, at, extra = {}) => gh(number, { state: 'MERGED', closed: true, closedAt: at, mergedAt: at, mergedBy: { login: by }, mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN', ...extra });
const closed = (number, at, extra = {}) => gh(number, { state: 'CLOSED', closed: true, closedAt: at, mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN', ...extra });

const OPEN = [
  gh(11, { title: 'Fix the PRs count', commits: commits(3), changedFiles: 4, additions: 38, deletions: 9 }),
  gh(12, { title: 'Files changed tab', reviewDecision: 'CHANGES_REQUESTED', mergeStateStatus: 'BLOCKED', latestReviews: [{ author: { login: 'ana' }, state: 'CHANGES_REQUESTED' }] }),
  gh(13, { title: 'Resume after WSL goes down', mergeStateStatus: 'BLOCKED', statusCheckRollup: [ok('lint'), running('test')] }),
  gh(14, { title: 'Bump electron from 33.2.0 to 33.3.1', author: bot('app/dependabot'), headRefName: 'dependabot/npm/electron', reviewDecision: '', latestReviews: [], mergeStateStatus: 'UNSTABLE', statusCheckRollup: [ok('test'), failed('lint')] }),
  gh(15, { title: 'Docs: onboarding flow', isDraft: true, reviewDecision: '', latestReviews: [], mergeStateStatus: 'DRAFT', statusCheckRollup: [] }),
];
const MERGED = [
  merged(21, 'ana', '2026-11-30T10:00:00Z', { title: 'Run chat: one card per PR' }),
  merged(22, 'eduardo', '2026-11-29T08:00:00Z', { title: 'Kit: tabs' }),
  merged(23, 'ana', '2026-11-27T12:00:00Z', { title: 'Engine: stacks' }),
];
const CLOSED = [
  closed(31, '2026-11-29T09:00:00Z', { title: 'Spike: isolate runs in containers' }),
  closed(32, '2026-11-26T09:00:00Z', { title: 'Update lodash', author: bot('app/renovate') }),
];
const ALL = [...OPEN, ...MERGED, ...CLOSED];

// the runs that opened a PR (run-pr.js listPulls' runs: [{ id, pr: { url } }])
const RUNS = [11, 12, 13, 21].map((n) => ({ id: `r${n}`, pr: { url: urlOf(n) } }));

const flag = (args, name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const STATES = { open: ['OPEN'], closed: ['CLOSED', 'MERGED'], merged: ['MERGED'], all: ['OPEN', 'CLOSED', 'MERGED'] };
const checksOf = (p) => (p.statusCheckRollup || []).map((c) => (c.status !== 'COMPLETED' ? 'pending' : c.conclusion === 'SUCCESS' ? 'success' : 'failure'));

// one word of `--search`: true when the PR matches it (an unknown qualifier matches everything)
function matchesWord(p, word) {
  const negated = word.startsWith('-');
  const w = negated ? word.slice(1) : word;
  const at = w.indexOf(':');
  const key = at > 0 ? w.slice(0, at).toLowerCase() : null;
  const value = at > 0 ? w.slice(at + 1).toLowerCase() : w.toLowerCase();
  let hit = true;
  if (key === null) hit = p.title.toLowerCase().includes(value) || String(p.number) === value;
  else if (key === 'is') hit = { open: p.state === 'OPEN', closed: p.state !== 'OPEN', merged: p.state === 'MERGED', unmerged: p.state !== 'MERGED', draft: p.isDraft, pr: true }[value] ?? true;
  else if (key === 'author') hit = p.author.login.toLowerCase() === value || p.author.login.toLowerCase() === `app/${value}`;
  else if (key === 'draft') hit = String(!!p.isDraft) === value;
  else if (key === 'review') hit = ({ approved: 'APPROVED', changes_requested: 'CHANGES_REQUESTED', required: 'REVIEW_REQUIRED', none: '' }[value] ?? p.reviewDecision) === p.reviewDecision;
  else if (key === 'status') {
    const b = checksOf(p);
    hit = { success: b.length > 0 && b.every((x) => x === 'success'), failure: b.includes('failure'), pending: b.includes('pending') }[value] ?? true;
  }
  return negated ? !hit : hit;
}

function prList(args) {
  const states = STATES[String(flag(args, '--state') || 'open').toLowerCase()] || STATES.open;
  let list = ALL.filter((p) => states.includes(p.state));
  const author = flag(args, '--author');
  if (author) list = list.filter((p) => matchesWord(p, `author:${author}`));
  const app = flag(args, '--app');
  if (app) list = list.filter((p) => p.author.login === `app/${app}`);
  const search = flag(args, '--search');
  if (search) list = list.filter((p) => String(search).split(/\s+/).filter(Boolean).every((w) => matchesWord(p, w)));
  list = list.slice(0, Number(flag(args, '--limit') || 30));
  const fields = flag(args, '--json');
  if (!fields) return list;
  const keys = String(fields).split(',');
  return list.map((p) => Object.fromEntries(keys.filter((k) => k in p).map((k) => [k, p[k]])));
}

// `gh api graphql -f query=… --jq …` → the commits per number, or the totals per state; {} for any other query
function graphql(args) {
  const query = String(args.find((a) => String(a).startsWith('query=')) || '');
  const asked = [...query.matchAll(/pullRequest\(number:(\d+)\)/g)].map((m) => Number(m[1]));
  if (asked.length) {
    return asked.map((n) => ALL.find((p) => p.number === n)).filter(Boolean).map((p) => ({ number: p.number, commits: p.commits.length }));
  }
  if (/open:pullRequests\(states:OPEN\)/.test(query)) {
    const count = (s) => ALL.filter((p) => p.state === s).length;
    return { open: count('OPEN'), merged: count('MERGED'), closed: count('CLOSED') };
  }
  return {};
}

// → { reader(cli, args), calls: ['gh pr list …'] }; reader is run-pr.js's `reader` and the host's readPrJson
function fakeGh({ graphql: answersGraphql = true } = {}) {
  const calls = [];
  const numberOf = (ref) => Number((/(\d+)\/?$/.exec(String(ref || '')) || [])[1]);
  const reader = async (cli, args = []) => {
    calls.push([cli, ...args].join(' '));
    if (args.join(' ').includes('acme/limited')) throw new Error(RATE_LIMIT);
    if (args[0] === 'api' && args[1] === 'graphql') return answersGraphql ? graphql(args) : {};
    if (args[0] === 'pr' && args[1] === 'list') return prList(args);
    if (args[0] === 'pr' && args[1] === 'view') return ALL.find((p) => p.number === numberOf(args[2])) || {};
    return {};
  };
  return { reader, calls };
}

module.exports = { REPO, LIMITED_REPO, RATE_LIMIT, RUNS, urlOf, fakeGh };
