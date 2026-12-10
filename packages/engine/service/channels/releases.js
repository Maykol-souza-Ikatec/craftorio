// Releases (#260, packages/engine/service/areas/releases.js): a project's release history and its next release
// for the Releases screen, the owner's notes of the next release, and the start of a release run.
// Ship itself is the release run's own gate (approval:resolve): no channel here pushes anything.

const {
  ANY,
  args,
  FLAG,
  listOf,
  nullable,
  OBJECT,
  orNone,
  PROJECT_ID,
  shape,
  STARTED,
  STRING,
  text,
} = require('../schemas');

const VERSION = nullable(text(100));
const TAG = text(200);
const BASE = nullable(text(200, 'A branch to release from (empty: the project\'s default branch).'));
// #274 upstream: a fork's { repo, url } (its releases are the upstream's); importError: why the platform's releases
// could not be read (the tags still list); platformLabel: the platform they came from (GitHub, GitLab)
const IMPORT = { upstream: ANY, importError: ANY, platformLabel: ANY };
const OVERVIEW = shape({ projectId: nullable(PROJECT_ID), mock: ANY, flow: STRING, stable: ANY, kpis: listOf(OBJECT), next: nullable(OBJECT), run: ANY, promoteVersion: ANY, flows: OBJECT, releases: listOf(OBJECT), ...IMPORT }, ['flow', 'kpis', 'flows', 'releases']);
const RELEASES = shape({ projectId: nullable(PROJECT_ID), releases: listOf(OBJECT), next: nullable(OBJECT), line: ANY, run: nullable(OBJECT), candidates: listOf(OBJECT), stable: ANY, ...IMPORT }, ['releases']);

module.exports = (ctx) => [
  // → { projectId, releases (newest first), next: { version, issues, runs, commits, cost, notes, generated }, line, run };
  // without a project, an empty history
  { channel: 'releases:list', method: 'listReleases', params: ['projectId'], schema: { params: args({ projectId: orNone(PROJECT_ID) }), result: RELEASES }, fn: (opts) => ctx.listReleases(opts) },
  // #270: what the Releases screen draws (packages/engine/domains/releases/release-overview.js) → { projectId,
  // flow, stable, kpis, next (issues with kind/area/cost, version with its reason, notes, readiness), run, flows
  // (milestone: the roadmap's release waiting; rc_stable: the candidates; per_merge, train), releases (with the code between tags) }
  // #274 refresh: the project's existing releases (its platform's) read again at once, not at most every few minutes
  { channel: 'releases:overview', method: 'releasesOverview', params: ['projectId', 'refresh'], schema: { params: args({ projectId: orNone(PROJECT_ID), refresh: FLAG }), result: OVERVIEW }, fn: ({ projectId, refresh }) => ctx.releasesOverview({ projectId, refresh: !!refresh }) },
  // a shipped release's summary, written by its release run (#290) → { version, runId, text }
  {
    channel: 'releases:summary',
    method: 'readReleaseSummary',
    params: ['projectId', 'version'],
    schema: { params: args({ projectId: PROJECT_ID, version: VERSION }, ['projectId']), result: shape({ version: STRING, runId: nullable(STRING), text: nullable(STRING) }) },
    fn: (opts) => ctx.readReleaseSummary(opts),
  },
  // the next release's notes as the owner edited them (empty: generated again) → the list
  { channel: 'releases:notes', method: 'saveReleaseNotes', params: ['projectId', 'notes'], schema: { params: args({ projectId: PROJECT_ID, notes: nullable(STRING) }, ['projectId']), result: RELEASES }, fn: (opts) => ctx.saveReleaseNotes(opts) },
  // starts the release run (the whole unit and E2E suites, then the Ship gate) → { runId, runDir }
  // #500 base: the branch to release from (empty: the project's default branch, the overview's next.base)
  {
    channel: 'releases:start',
    method: 'startRelease',
    params: ['projectId', 'version', 'simulated', 'base'],
    schema: { params: args({ projectId: PROJECT_ID, version: VERSION, simulated: FLAG, base: BASE }, ['projectId']), result: STARTED },
    fn: ({ projectId, version, simulated, base }) => ctx.startRelease({ projectId, version: version || '', simulated: !!simulated, base: base || '' }),
  },
  // #489: a release candidate on Hold (the night's train never promotes it), or off (held: false) → the list
  {
    channel: 'releases:hold',
    method: 'holdCandidate',
    params: ['projectId', 'tag', 'held'],
    schema: { params: args({ projectId: PROJECT_ID, tag: TAG, held: FLAG }, ['projectId', 'tag']), result: RELEASES },
    fn: ({ projectId, tag, held }) => ctx.holdCandidate({ projectId, tag, held: held !== false }),
  },
  // #489: promotes the release candidate of a commit to the stable release `version` (empty: the
  // suggestion), without a rebuild: only its tag is pushed → the list; a commit without an rc is refused
  {
    channel: 'releases:promote',
    method: 'promoteRelease',
    params: ['projectId', 'commit', 'version'],
    schema: { params: args({ projectId: PROJECT_ID, commit: TAG, version: VERSION }, ['projectId', 'commit']), result: RELEASES },
    fn: ({ projectId, commit, version }) => ctx.promoteRelease({ projectId, commit, version: version || '' }),
  },
  // #286: the project's release process read from its folder (tags, CI files, changesets, release tools): { flow,
  // pieces, findings }. Read-only and offline: nothing is written and the platform is never read.
  {
    channel: 'releases:analysis',
    method: 'releaseAnalysis',
    params: ['projectId'],
    schema: { params: args({ projectId: PROJECT_ID }, ['projectId']), result: shape({ flow: STRING, pieces: OBJECT, findings: listOf(OBJECT) }, ['flow', 'pieces', 'findings']) },
    fn: ({ projectId }) => ctx.releaseAnalysis({ projectId }),
  },
  // #286: the owner's Apply on a finding's suggested change (`finding`, its id) or a "change flow" (`flow`): files
  // ONE issue of type ci in the project's backlog for the ci workflow → { issue }. Nothing is applied without it.
  {
    channel: 'releases:apply-suggestion',
    method: 'applyReleaseSuggestion',
    params: ['projectId', 'finding', 'flow'],
    schema: { params: args({ projectId: PROJECT_ID, finding: nullable(text(100)), flow: nullable(text(100)) }, ['projectId']), result: shape({ issue: OBJECT }, ['issue']) },
    fn: ({ projectId, finding, flow }) => ctx.applyReleaseSuggestion({ projectId, finding: finding || null, flow: flow || null }),
  },
];
