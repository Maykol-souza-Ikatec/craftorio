// Characterization of the releases module before its typed entry (#176): the exports the engine,
// the service, the fronts and the project and workspace modules use today, and what the pure ones
// return (semver, version bumps, durations, product tags). Pins what the code does now, including
// two edges that look wrong (a `v` in compareSemver, a product with no tag_prefix in productTag).
const test = require('node:test');
const assert = require('node:assert/strict');

const load = (file) => require(`../../domains/releases/${file}`);
const typeOf = (v) => (Array.isArray(v) ? 'array' : typeof v);
const fns = (names) => Object.fromEntries(names.map((n) => [n, 'function']));

test('#176 pin: the releases exports used outside the module', () => {
  const surface = {
    'release-analysis': fns(['analyzeReleaseProcess', 'flowSuggestion']),
    'release-city': fns(['listTags', 'previousTag', 'readReleaseCity', 'recentCommits']),
    'release-flow-templates': { RELEASE_FLOWS: 'array', ...fns(['projectAfterFlowSwitch', 'templateFiles', 'templateText']) },
    'release-import': fns(['classifyTag', 'containingTags', 'mergeHistory', 'parsePlatformReleases', 'readPlatformReleases', 'readTags', 'takenTag']),
    'release-notes': fns(['draftNotes', 'parseChangeset']),
    'release-overview': { FLOW_OF: 'object', ...fns(['buildOverview', 'bumpVersion', 'codeStatsOf', 'durationText', 'flowOf', 'issueFacts', 'readCodeBetweenTags', 'readCommitsSinceTag']) },
    releases: fns([
      'candidatesSinceStable', 'closeLeftOpen', 'historyError', 'historyText', 'holdCandidate', 'intentCommits',
      'intentSince', 'issuesSinceStable', 'lastRelease', 'mainProduct', 'markReleased', 'mergesSinceStable',
      'nextRelease', 'productOf', 'productTag', 'promoteRelease', 'pushBase', 'readReleases', 'recordCandidate',
      'recordRelease', 'releaseCards', 'releaseNotes', 'releaseSemver', 'releaseTagOf', 'saveNextNotes',
      'shipRelease', 'sortReleases', 'stableVersion', 'tagName', 'tagRelease', 'testResults',
      'writeProductVersion', 'writeReleaseNotes', 'writeReleaseVersion',
    ]),
    semver: fns(['compareSemver', 'newestStableSemver', 'releaseSemver']),
  };
  for (const [file, names] of Object.entries(surface)) {
    const mod = load(file);
    for (const [name, type] of Object.entries(names)) assert.equal(typeOf(mod[name]), type, `${file}.${name}`);
  }
});

test('#176 pin: the release flows and their manifest names', () => {
  assert.deepEqual(load('release-flow-templates').RELEASE_FLOWS.map((f) => (typeof f === 'string' ? f : f.id)), ['milestone', 'per-merge', 'train', 'rc-stable']);
  assert.deepEqual(load('release-overview').FLOW_OF, { milestone: 'milestone', 'per-merge': 'per_merge', train: 'train', 'rc-stable': 'rc_stable' });
});

test('#176 pin: releaseSemver and newestStableSemver', () => {
  const { releaseSemver, newestStableSemver } = load('semver');
  assert.equal(releaseSemver('v1.2.3'), '1.2.3');
  assert.equal(releaseSemver('1.2.3-rc.1+b'), '1.2.3-rc.1+b');
  for (const name of ['v1.4', 'release-x', '', undefined]) assert.equal(releaseSemver(name), null, String(name));
  assert.equal(newestStableSemver(['v1.2.0', '1.10.0', '2.0.0-rc.1', 'x', '1.9.9']), '1.10.0');
  assert.equal(newestStableSemver([]), null);
});

test('#176 pin: compareSemver orders by precedence and throws on a leading v', () => {
  const { compareSemver } = load('semver');
  assert.equal(compareSemver('1.2.3', '1.2.4'), -1);
  assert.equal(compareSemver('2.0.0', '1.9.9'), 1);
  assert.equal(compareSemver('1.2.3-rc.1', '1.2.3'), -1);
  assert.equal(compareSemver('1.0.0-alpha', '1.0.0-beta'), -1);
  assert.equal(compareSemver('1.0.0-rc.2', '1.0.0-rc.10'), -8);
  assert.equal(compareSemver('1.0.0+a', '1.0.0+b'), 0);
  assert.throws(() => compareSemver('v2.0.0', '1.9.9'), TypeError);
});

test('#176 pin: bumpVersion and durationText', () => {
  const { bumpVersion, durationText } = load('release-overview');
  assert.equal(bumpVersion('1.2.3', 'patch'), '1.2.4');
  assert.equal(bumpVersion('v1.2.3', 'minor'), 'v1.3.0');
  assert.equal(bumpVersion('1.2.3', 'major'), '2.0.0');
  assert.equal(bumpVersion('1.2.3', 'none'), '1.2.4');
  assert.equal(bumpVersion('x', 'patch'), '');
  assert.equal(durationText(0), '0min');
  assert.equal(durationText(59e3), '0min');
  assert.equal(durationText(45 * 60e3), '45min');
  assert.equal(durationText((4 * 60 + 16) * 60e3), '4h 16min');
  assert.equal(durationText((3 * 24 + 2) * 3600e3), '3d 2h');
});

test('#176 pin: productTag prefixes the version, even with no tag_prefix', () => {
  const { productTag } = load('releases');
  assert.equal(productTag({ tag_prefix: 'app-v' }, '1.2.3'), 'app-v1.2.3');
  assert.equal(productTag({}, 'v1.2.3'), 'undefined1.2.3');
  assert.equal(productTag({}, 'spring'), null);
});
