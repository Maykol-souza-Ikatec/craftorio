// The PRs / MRs screen (#812, packages/engine/service/areas/pulls.js): every open pull/merge request of a project,
// grouped by what it needs (run-pr.js listPulls), and its Merge / Close from the list, a PR no run opened too.
// The merge and the close go through the same rules as the Run screen's card (#810, run-pr.js mergePr / closePr).

// #225: pulls:list takes a state, filters and a page cursor, and answers the counts per state and the PRs
// (fronts/build/views/pulls/mock-data.js's contract); a value outside the enums is refused (400, contract.js).

const {
  args,
  described,
  FLAG,
  INT,
  listOf,
  OBJECT,
  orNone,
  PROJECT_ID,
  shape,
  STRING,
  text,
} = require('../schemas');

const URL_ARG = text(500, 'The pull/merge request\'s URL, as the list gave it.');
// #225: one value of a list (or none: the default)
const choice = (values, description) => ({ type: ['string', 'null'], enum: [...values, null], description });
const ORNULL_INT = { type: ['integer', 'null'] };
const ORNULL_TEXT = { type: ['string', 'null'] };
// a schema or null, as a list of types (not oneOf: a refusal names the field inside, e.g. filters.ci)
const orNull = (schema) => ({ ...schema, type: [schema.type, 'null'] });
const FILTERS = orNull(args({
  author: choice(['people', 'bots'], 'people: the PRs of people; bots: the bots\' PRs (Dependabot, Renovate…).'),
  fromRun: described(FLAG, 'true: the PRs a run opened; false: the PRs no run opened.'),
  ci: choice(['passed', 'failed', 'running', 'none'], 'The CI status of the PRs listed.'),
  review: choice(['approved', 'changes_requested', 'required', 'none'], 'The review status of the PRs listed.'),
  search: text(200, 'Words of the title (or a number).'),
}));
const PULL = shape({
  number: INT,
  title: STRING,
  url: STRING,
  author: ORNULL_TEXT,
  bot: FLAG,
  draft: FLAG,
  state: { type: 'string', enum: ['open', 'merged', 'closed'] },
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
        state: choice(['open', 'merged', 'closed'], 'The PRs\' state: open (the default), merged or closed.'),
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
];
