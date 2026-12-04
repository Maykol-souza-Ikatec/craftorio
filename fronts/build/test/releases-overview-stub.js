// The Releases screen's data in the renderer tests (#270): the releases:list fixtures the tests write,
// turned into releases:overview the way the engine builds it (packages/engine/domains/releases/release-overview.js).
//   releasesApi(list, extra)  the api stubs: listReleases (the Roadmap and Home still read it) and
//                             releasesOverview (the Releases screen), plus `extra`
//   overviewOf(list, ahead)   that list's overview (ahead: commits since the newest tag, null unknown)
const path = require('path');
const { buildOverview } = require(path.join(__dirname, '..', '..', '..', 'packages', 'engine', 'domains', 'releases', 'release-overview'));

const NOW = Date.parse('2026-12-04T00:00:00.000Z');
// a fixture's next release may count its runs (releases:list gives the list)
const nextOf = (next) => (next ? { ...next, runs: Array.isArray(next.runs) ? next.runs : [] } : null);
// ahead: the commits since the newest shipped tag (null: unknown, as before)
const overviewOf = (list, ahead = null) => buildOverview({ list: { projectId: 'p1', candidates: [], run: null, line: null, ...list, next: nextOf(list.next) }, now: NOW, ahead });

function releasesApi(list, extra = {}) {
  return { listReleases: async () => list, releasesOverview: async () => overviewOf(list), ...extra };
}

module.exports = { overviewOf, releasesApi };
