// #161 acceptance, written before the code: the quick rule ("Create issue and prioritize" without the Product
// Owner, a Settings option) keeps placeRefactor (packages/engine/domains/refactor/refactor-cadence.js), with two
// changes:
// - package.json and the lock files (package-lock.json, yarn.lock, pnpm-lock.yaml) no longer count as a clash
//   between dependency findings (items whose files are only those): the second one joins the first one's stage;
//   a real shared source file still clashes;
// - an issue prioritized within a few minutes of the last one joins the stage that one went to, instead of a new
//   stage. Assumed shape: a roadmap item carries `prioritizedAt` (ISO), placeRefactor takes `now` (ms or ISO).
// The module is loaded inside each test so each fails on its own.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/refactor/refactor-cadence');

const item = (id, number, status, files = [], extra = {}) => ({ id, number, issues: [{ number }], status, files, ...extra });
const roadmapOf = (...stages) => ({ stages: stages.map((items, i) => ({ id: `stage-${i + 1}`, name: `Stage ${i + 1}`, items })) });

const NOW = Date.parse('2026-12-02T10:00:00.000Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
const MINUTE = 60e3;

// ---------- package.json and lock files between dependency findings ----------

for (const [label, files] of [
  ['package.json + package-lock.json', ['package.json', 'package-lock.json']],
  ['package.json + yarn.lock', ['package.json', 'yarn.lock']],
  ['package.json + pnpm-lock.yaml', ['package.json', 'pnpm-lock.yaml']],
]) {
  test(`#161 quick rule: two dependency findings (${label}) go in the same stage, the second joins the first one's`, () => {
    const { placeRefactor } = load();
    // a done stage, then the stage holding the first dependency finding's item (planned)
    const roadmap = roadmapOf([item('a', 5, 'done', ['src/a.js'])], [item('dep1', 500, 'planned', files)]);
    assert.equal(placeRefactor({ roadmap, files }).stage, 1, 'the manifest and lock file are no clash between dependency findings');
  });
}

test('#161 quick rule: a dependency finding joins a stage of two dependency items already (no stage per finding)', () => {
  const { placeRefactor } = load();
  const deps = ['package.json', 'package-lock.json'];
  const roadmap = roadmapOf([item('dep1', 500, 'planned', deps), item('dep2', 501, 'planned', deps)]);
  assert.equal(placeRefactor({ roadmap, files: deps }).stage, 0);
});

// (guard, already green before #161) a real shared source file still clashes
test('#161 guard: a shared source file still clashes: after that stage', () => {
  const { placeRefactor } = load();
  const roadmap = roadmapOf([item('a', 5, 'planned', ['src/core.js'])]);
  assert.equal(placeRefactor({ roadmap, files: ['src/core.js'] }).stage, 1);
});

// assumption: "between dependency findings" means both items touch only manifest/lock files; an item that also
// changes source code next to package.json is no dependency finding, so package.json still clashes with it
test('#161 guard: package.json still clashes with an item that is not a dependency finding (it touches code too)', () => {
  const { placeRefactor } = load();
  const roadmap = roadmapOf([item('feat', 7, 'planned', ['package.json', 'src/app.js'])]);
  assert.equal(placeRefactor({ roadmap, files: ['package.json', 'package-lock.json'] }).stage, 1);
});

// ---------- prioritized within a few minutes: the same stage ----------

test('#161 quick rule: a finding prioritized a minute after the last one joins the stage just created (roadmap done)', () => {
  const { placeRefactor } = load();
  // the roadmap is done; the last stage was just created for the first finding (prioritized a minute ago)
  const roadmap = roadmapOf(
    [item('a', 5, 'done', ['src/a.js'])],
    [item('first', 432, 'planned', ['src/core.js'], { prioritizedAt: ago(MINUTE) })],
  );
  assert.equal(placeRefactor({ roadmap, files: ['src/core.js'], now: NOW }).stage, 1, 'joins the stage of the one prioritized a minute ago');
});

test('#161 quick rule: a finding prioritized hours after the last one opens its own stage', () => {
  const { placeRefactor } = load();
  const roadmap = roadmapOf(
    [item('a', 5, 'done', ['src/a.js'])],
    [item('first', 432, 'planned', ['src/core.js'], { prioritizedAt: ago(3 * 60 * MINUTE) })],
  );
  assert.equal(placeRefactor({ roadmap, files: ['src/core.js'], now: NOW }).stage, 2, 'a new stage at the end');
});

test('#161 quick rule: `now` given as an ISO string works the same', () => {
  const { placeRefactor } = load();
  const roadmap = roadmapOf(
    [item('a', 5, 'done', ['src/a.js'])],
    [item('first', 432, 'planned', ['src/core.js'], { prioritizedAt: ago(MINUTE) })],
  );
  assert.equal(placeRefactor({ roadmap, files: ['src/core.js'], now: new Date(NOW).toISOString() }).stage, 1);
});

test('#161 quick rule: the window never puts a finding in a finished stage', () => {
  const { placeRefactor } = load();
  // the item prioritized a minute ago already ran (done): its stage is finished, so a new stage
  const roadmap = roadmapOf([item('first', 432, 'done', ['src/core.js'], { prioritizedAt: ago(MINUTE) })]);
  assert.equal(placeRefactor({ roadmap, files: ['src/core.js'], now: NOW }).stage, 1);
});
