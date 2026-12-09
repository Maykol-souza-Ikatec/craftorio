// The PRs / MRs screen (#812, packages/engine/service/areas/pulls.js): every open pull/merge request of a project,
// grouped by what it needs (run-pr.js listPulls), and its Merge / Close from the list, a PR no run opened too.
// The merge and the close go through the same rules as the Run screen's card (#810, run-pr.js mergePr / closePr).

// #225: pulls:list takes a state, filters and a page cursor, and answers the counts per state and the PRs
// (the PRs screen's contract, fronts/build/views/pulls/pulls-preview.js); a value outside the enums is refused (400, contract.js).

const {
  PULL_AUTHORS,
  PULL_CI,
  PULL_REVIEW,
  PULL_STATES,
} = require('../../domains/run/run-pr');
const {
  CHECK_BUCKETS,
  COMMIT_CI,
  DIFF_KINDS,
  FILE_STATUSES,
  GATE_STATUSES,
  TIMELINE_KINDS,
} = require('../../domains/run/pull-detail');
const { DRAFT_TARGETS } = require('../../domains/run/pull-drafts');
const { REFUSAL_CODES } = require('../../domains/run/review-refusal');
const {
  args,
  BOOL,
  choice,
  described,
  FLAG,
  INT,
  listOf,
  OBJECT,
  oneOf,
  orNone,
  orNull,
  PROJECT_ID,
  shape,
  STRING,
  text,
} = require('../schemas');

const URL_ARG = text(500, 'The pull/merge request\'s URL, as the list gave it.');
const ORNULL_INT = orNull(INT);
const ORNULL_TEXT = orNull(STRING);
const FILTERS = orNull(args({
  author: choice(PULL_AUTHORS, 'people: the PRs of people; bots: the bots\' PRs (Dependabot, Renovate…).'),
  fromRun: described(FLAG, 'true: the PRs a run opened; false: the PRs no run opened.'),
  ci: choice(PULL_CI, 'The CI status of the PRs listed.'),
  review: choice(PULL_REVIEW, 'The review status of the PRs listed.'),
  search: text(200, 'Words of the title (or a number).'),
}));
const PULL = shape({
  number: INT,
  title: STRING,
  url: STRING,
  author: ORNULL_TEXT,
  bot: FLAG,
  draft: FLAG,
  state: { type: 'string', enum: PULL_STATES },
  createdAt: ORNULL_TEXT,
  updatedAt: ORNULL_TEXT,
  mergedAt: ORNULL_TEXT,
  mergedBy: ORNULL_TEXT,
  closedAt: ORNULL_TEXT,
  commits: ORNULL_INT,
  changedFiles: ORNULL_INT,
  additions: ORNULL_INT,
  deletions: ORNULL_INT,
  ci: OBJECT,
  review: OBJECT,
  conflicts: OBJECT,
  runId: ORNULL_TEXT,
  stack: { type: ['object', 'null'] },
  group: STRING,
  next: shape({ key: STRING }, ['key']),
}, ['number', 'url', 'state', 'group', 'next']);
const COUNTS = orNull(shape({ open: INT, merged: INT, closed: INT }, ['open', 'merged', 'closed']));
const PROJECT_PULLS = shape({
  projectId: ORNULL_TEXT,
  name: ORNULL_TEXT,
  platform: ORNULL_TEXT,
  repo: ORNULL_TEXT,
  error: ORNULL_TEXT,
  reason: ORNULL_TEXT,
  counts: COUNTS,
  pulls: listOf(PULL),
  groups: OBJECT,
  nextCursor: ORNULL_TEXT,
}, ['projectId', 'counts', 'pulls', 'groups']);
// #226: one PR's detail (the PRs screen's Details): its run is null for a PR no run opened
const ISSUE = { type: ['integer', 'string', 'null'] };
const GATE = shape({ name: STRING, status: { type: 'string', enum: GATE_STATUSES }, by: ORNULL_TEXT, at: ORNULL_TEXT }, ['name', 'status']);
// #227: the PR's files, their diffs ({ [path]: diff }), its commits and what changed since the owner's last review
const FILES = listOf(shape({
  path: STRING,
  status: { type: 'string', enum: FILE_STATUSES },
  additions: INT,
  deletions: INT,
  fixRound: ORNULL_INT,
  viewed: BOOL,
}, ['path', 'status']));
const DIFF_LINE = shape({ kind: { type: 'string', enum: DIFF_KINDS }, old: ORNULL_INT, new: ORNULL_INT, text: STRING }, ['kind']);
const DIFFS = { type: 'object', additionalProperties: shape({ commit: STRING, hunks: listOf(shape({ header: STRING, lines: listOf(DIFF_LINE) }, ['lines'])) }, ['hunks']) };
const COMMITS = listOf(shape({ sha: STRING, message: STRING, author: STRING, at: STRING, ci: { type: 'string', enum: COMMIT_CI } }, ['sha']));
const SINCE_REVIEW = orNull(shape({ commits: listOf(STRING), files: listOf(STRING) }, ['commits', 'files']));
// #229: the PR's checks (durationSec null while one runs; log: a failed one's last lines, null when unread)
const CHECKS = listOf(shape({
  name: STRING,
  bucket: { type: 'string', enum: CHECK_BUCKETS },
  durationSec: ORNULL_INT,
  url: STRING,
  log: ORNULL_TEXT,
}, ['name', 'bucket']));
const CHECK_NAME = text(200, 'The check\'s name (checks[].name of pulls:detail).');
const DETAIL = shape({
  body: ORNULL_TEXT,
  labels: listOf(STRING),
  reviewers: listOf(shape({ login: STRING, state: STRING }, ['login'])),
  run: { ...shape({ id: STRING, workflow: ORNULL_TEXT, issue: ISSUE, gates: listOf(GATE) }, ['id', 'gates']), type: ['object', 'null'] },
  fixRounds: shape({ used: INT, max: INT, tokens: INT }, ['used', 'max']),
  timeline: listOf(shape({ kind: { type: 'string', enum: TIMELINE_KINDS }, at: STRING, actor: STRING }, ['kind', 'at', 'actor'])),
  // #228: every review thread (resolved ones too) with all its comments; agent: { round } marks a run's answer
  threads: listOf(shape({
    id: STRING,
    path: ORNULL_TEXT,
    line: ORNULL_INT,
    resolved: FLAG,
    comments: listOf(shape({ id: STRING, author: STRING, body: STRING, at: ORNULL_TEXT, agent: { ...shape({ round: INT }, ['round']), type: ['object', 'null'] } }, ['id', 'author', 'body'])),
  }, ['id', 'comments'])),
  reviews: listOf(shape({ id: STRING, author: STRING, state: STRING, body: STRING, at: ORNULL_TEXT }, ['id', 'author', 'state'])),
  files: FILES,
  diffs: DIFFS,
  commits: COMMITS,
  sinceReview: SINCE_REVIEW,
  changesError: ORNULL_TEXT,
  checks: CHECKS,
  // #317: who reviews: the PR's author, the signed-in account's login (null when unread), whether it is its own PR,
  // and the verdicts the platform lets it give (GitHub: none but a comment on one's own PR; GitLab: the project's
  // approval rules)
  reviewAs: shape({ author: ORNULL_TEXT, login: ORNULL_TEXT, own: BOOL, approve: BOOL, requestChanges: BOOL }, ['own', 'approve', 'requestChanges']),
}, ['labels', 'reviewers', 'run', 'fixRounds', 'timeline']);
const DETAIL_ERROR = shape({ error: STRING }, ['error']);
// #228: the review actions' answers and the draft (domains/run/pull-drafts.js)
const WRITE_RESULT = shape({ ok: FLAG, error: STRING }, ['ok']);
// a review with nothing to post makes no call: ok, with `nothing` (the screen says nothing was published)
// #317: a refused review's code (GitHub's known refusals, worded by the screen), its reason (errors[]' text) and the
// raw answer (details)
const REVIEW_RESULT = shape({
  ok: FLAG,
  nothing: FLAG,
  error: STRING,
  code: { type: 'string', enum: REFUSAL_CODES },
  reason: STRING,
  details: STRING,
}, ['ok']);
const THREAD_ID = text(200, 'The review thread\'s node id, or a GitLab discussion\'s id (threads[].id of pulls:detail).');
const BODY = text(65000, 'The text, in Markdown.');
const DRAFT = shape({
  comments: listOf(shape({ id: STRING, path: STRING, line: ORNULL_INT, body: STRING, to: { type: 'string', enum: DRAFT_TARGETS } }, ['id', 'body', 'to'])),
}, ['comments']);

module.exports = (ctx) => [
  // → { projects: [{ projectId, name, platform, repo, error, reason, counts: { open, merged, closed }, pulls,
  // groups: { needYou, waiting, others }, nextCursor }] }; without a project, every project. #225: state (open by
  // default), filters and cursor (a previous answer's nextCursor: the next page)
  {
    channel: 'pulls:list',
    method: 'listPullRequests',
    params: ['projectId', 'state', 'filters', 'cursor'],
    schema: {
      params: args({
        projectId: orNone(PROJECT_ID),
        state: choice(PULL_STATES,'The PRs\' state: open (the default), merged or closed.'),
        filters: FILTERS,
        cursor: orNull(text(40, 'A previous answer\'s nextCursor: the next page.')),
      }),
      result: shape({ projects: listOf(PROJECT_PULLS) }, ['projects']),
    },
    // async: a refused argument is a rejected promise, as the answer is (service/index.js guarded)
    fn: async (opts) => ctx.listPullRequests(opts),
  },
  // merges a listed PR (a merge commit; admin: ignoring the protection, only with that permission), refused unless the
  // list offers it (a stack's bottom PR only) → { merged, commit?, error?, blockers? }
  {
    channel: 'pulls:merge',
    method: 'mergePullRequest',
    params: ['projectId', 'url', 'admin'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG, admin: FLAG }, ['projectId', 'url']), result: OBJECT },
    fn: (opts) => ctx.mergePullRequest(opts),
  },
  // closes a listed PR without merging (after the card's confirmation) → { closed, error? }
  {
    channel: 'pulls:close',
    method: 'closePullRequest',
    params: ['projectId', 'url'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG }, ['projectId', 'url']), result: OBJECT },
    fn: (opts) => ctx.closePullRequest(opts),
  },
  // #226: one PR's detail, any PR (a run's, a person's, a bot's) → { body, labels, reviewers, run (null: no run
  // opened it), fixRounds, timeline }, or { error } when the platform cannot read it (deleted, no access)
  {
    channel: 'pulls:detail',
    method: 'pullRequestDetail',
    params: ['projectId', 'url'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG }, ['projectId', 'url']), result: oneOf(DETAIL, DETAIL_ERROR) },
    fn: async (opts) => ctx.pullRequestDetail(opts),
  },
  // #227: one commit's files and diffs (commit), or one file's whole diff, a large one too (path) → { files, diffs },
  // or { error } when the platform cannot read the PR
  {
    channel: 'pulls:files',
    method: 'pullRequestFiles',
    params: ['projectId', 'url', 'commit', 'path'],
    schema: {
      params: args({
        projectId: PROJECT_ID,
        url: URL_ARG,
        commit: orNull(text(64, 'A commit of the PR (its sha): only its changes.')),
        path: orNull(text(1000, 'A file of the PR: its whole diff.')),
      }, ['projectId', 'url']),
      result: oneOf(shape({ files: FILES, diffs: DIFFS }, ['files', 'diffs']), DETAIL_ERROR),
    },
    fn: async (opts) => ctx.pullRequestFiles(opts),
  },
  // #227: marks (viewed true) or clears a PR's file as viewed by the owner, kept in the workspace → { ok, viewed }
  {
    channel: 'pulls:viewed',
    method: 'pullRequestFileViewed',
    params: ['projectId', 'url', 'path', 'viewed'],
    schema: {
      params: args({ projectId: PROJECT_ID, url: URL_ARG, path: text(1000, 'The file\'s path in the PR.'), viewed: BOOL }, ['projectId', 'url', 'path', 'viewed']),
      result: OBJECT,
    },
    fn: async (opts) => ctx.pullRequestFileViewed(opts),
  },
  // #228: a comment on the PR's conversation → { ok, error? } (a refusal for permission says so)
  {
    channel: 'pulls:comment',
    method: 'commentPullRequest',
    params: ['projectId', 'url', 'body'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG, body: BODY }, ['projectId', 'url', 'body']), result: WRITE_RESULT },
    fn: async (opts) => ctx.commentPullRequest(opts),
  },
  // #228: a reply on a review thread → { ok, error? }
  {
    channel: 'pulls:reply',
    method: 'replyPullRequestThread',
    params: ['projectId', 'url', 'threadId', 'body'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG, threadId: THREAD_ID, body: BODY }, ['projectId', 'url', 'threadId', 'body']), result: WRITE_RESULT },
    fn: async (opts) => ctx.replyPullRequestThread(opts),
  },
  // #228: resolves a review thread (resolved false: unresolves it) → { ok, error? }
  {
    channel: 'pulls:resolveThread',
    method: 'resolvePullRequestThread',
    params: ['projectId', 'url', 'threadId', 'resolved'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG, threadId: THREAD_ID, resolved: FLAG }, ['projectId', 'url', 'threadId']), result: WRITE_RESULT },
    fn: async (opts) => ctx.resolvePullRequestThread(opts),
  },
  // #228: one review (approve / request changes / comment) with the body and the draft's `github` comments; they
  // leave the draft once posted (a retry posts nothing twice) → { ok, error? }
  {
    channel: 'pulls:submitReview',
    method: 'submitPullRequestReview',
    params: ['projectId', 'url', 'event', 'body'],
    schema: {
      params: args({ projectId: PROJECT_ID, url: URL_ARG, event: choice(['approve', 'request_changes', 'comment'], 'The review\'s verdict (comment by default).'), body: orNull(BODY) }, ['projectId', 'url']),
      result: REVIEW_RESULT,
    },
    fn: async (opts) => ctx.submitPullRequestReview(opts),
  },
  // #228: the PR's review draft, kept by the app → { comments: [{ id, path, line, body, to: agent | github }] }
  {
    channel: 'pulls:draft',
    method: 'pullRequestDraft',
    params: ['projectId', 'url'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG }, ['projectId', 'url']), result: DRAFT },
    fn: async (opts) => ctx.pullRequestDraft(opts),
  },
  // #228: adds a comment on a diff line to the draft → the draft
  {
    channel: 'pulls:draftAdd',
    method: 'addPullRequestDraftComment',
    params: ['projectId', 'url', 'comment'],
    schema: {
      params: args({
        projectId: PROJECT_ID,
        url: URL_ARG,
        comment: args({ path: text(1000, 'The file\'s path.'), line: INT, body: BODY, to: { type: 'string', enum: DRAFT_TARGETS } }, ['body', 'to']),
      }, ['projectId', 'url', 'comment']),
      result: DRAFT,
    },
    fn: async (opts) => ctx.addPullRequestDraftComment(opts),
  },
  // #228: removes a draft comment by its id → the draft
  {
    channel: 'pulls:draftRemove',
    method: 'removePullRequestDraftComment',
    params: ['projectId', 'url', 'id'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG, id: text(100, 'The draft comment\'s id.') }, ['projectId', 'url', 'id']), result: DRAFT },
    fn: async (opts) => ctx.removePullRequestDraftComment(opts),
  },
  // #228: the draft's `agent` comments → a fix round of the run that opened the PR (waiting in its PR monitor);
  // a PR no run opened is refused → { queued, round?, error? }
  {
    channel: 'pulls:sendToAgents',
    method: 'sendPullRequestDraftToAgents',
    params: ['projectId', 'url'],
    schema: { params: args({ projectId: PROJECT_ID, url: URL_ARG }, ['projectId', 'url']), result: shape({ queued: FLAG, round: INT, error: STRING }, ['queued']) },
    fn: async (opts) => ctx.sendPullRequestDraftToAgents(opts),
  },
  // #229: reruns the failed jobs of a check's workflow run → { ok, checks } (the PR's checks read again) or { error }
  {
    channel: 'pulls:rerunCheck',
    method: 'rerunPullRequestCheck',
    params: ['projectId', 'url', 'name'],
    schema: {
      params: args({ projectId: PROJECT_ID, url: URL_ARG, name: CHECK_NAME }, ['projectId', 'url', 'name']),
      result: oneOf(shape({ ok: FLAG, checks: CHECKS }, ['ok']), DETAIL_ERROR),
    },
    fn: async (opts) => ctx.rerunPullRequestCheck(opts),
  },
  // #229: "Open a fix run" on a failed check of a PR no run opened: the project's workflow for fixes on the PR's
  // branch, the check's log as its task, through the normal start → { runId } or { error }
  {
    channel: 'pulls:fixRun',
    method: 'startPullRequestFixRun',
    params: ['projectId', 'url', 'name'],
    schema: {
      params: args({ projectId: PROJECT_ID, url: URL_ARG, name: CHECK_NAME }, ['projectId', 'url', 'name']),
      result: oneOf(shape({ runId: STRING }, ['runId']), DETAIL_ERROR),
    },
    fn: async (opts) => ctx.startPullRequestFixRun(opts),
  },
];
