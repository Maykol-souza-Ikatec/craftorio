// Screenshot seed of the Releases LAB screen (--view releases-lab, proto/2): the demo project's releases
// of the Releases screen's seed (./releases.js: two shipped releases, a merge not pushed yet), which the
// engine's releases:overview turns into the screen (packages/engine/domains/releases/release-overview.js).
// Its flows: --click "[data-rl-flow=per_merge]" (train, rc_stable); the mock: --click "[data-rl-mock='1']";
// the comparison: --click "[data-testid=rl-open-compare]".

const { seed } = require('./releases');

module.exports = { seed };
