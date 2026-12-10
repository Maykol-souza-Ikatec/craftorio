// #122 R2 (review round 1, commit 825f2bbd): the review's "Detect from the files" (the kind tile with no value, or
// the same choice in wizard-kind-select) reads projects:inputHints (api.projectInputHints, detectedKind) and shows the
// answer in wizard-kind-detect-result: "Reading the files…" meanwhile, "Detected: <kind>", "No kind detected in the
// files: pick one." (detectedKind null) or "Could not read the files: pick one." (a failed read). A kind picked
// afterwards (or while reading) removes the result; it never shows next to wizard-kind-detected.
// Not covered here: the result cleared by Edit the URL (wizard-edit-repo only shows on a failed import, never on the
// review; its freshReview reset is the same as a new wizard's).
// On the real page (renderer-app-harness.js, through project-wizard-helpers.js), as project-wizard-details-122 does.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const clone = (x) => JSON.parse(JSON.stringify(x));

const NO_KIND = {
  projectId: W.PID, status: 'analyzed', cli: W.CLI_OK,
  jobs: W.jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile: { mode: 'remote', ci: 'release', tests: 'unit' } }, projectMap: { status: 'done' }, ranking: { status: 'done' } }),
};
const FACTS = { state: 'ok', exclude: [], model: { files: [], languages: [], danger_zone: [], complexity: { metric: 'cyclomatic', tool: 'test' } } };
const CITY = { state: 'ok', model: { grouping: 'folders', districts: [] }, validation: null, refresh: { suggested: false, unmatchedShare: 0, newFolders: [] }, mapRun: null };
const REPORT_VIEW = { report: { id: 'r1', date: '2026-10-20T10:00:00Z', head: null, simulated: true, report: { summary: 'A tool.', areas: [], findings: [] } }, previousId: null, gone: [], runsSince: 0, findings: [] };

// The review of an analysed import whose kind is not known; hints: what api.projectInputHints does
async function atReview(hints) {
  const app = await W.atAnalysis({
    api: {
      architectureCity: async () => clone(CITY),
      architectureFacts: async () => clone(FACTS),
      architectureReport: async () => clone(REPORT_VIEW),
      getBacklog: async () => ({ issues: [] }),
      refactorProposals: async () => [],
      projectInputHints: hints,
    },
  });
  await W.press(app, 'wizard-workflows-choice-analyze');
  await W.emit(app, NO_KIND);
  await W.press(app, 'wizard-next');
  assert.equal(W.currentStep(app), 'review', 'the wizard is on the review step');
  await app.settle(20);
  return app;
}

const textOf = (el) => (el ? H.visibleText(el.inner).replace(/\s+/g, ' ').trim() : null);
const result = (app) => textOf(W.byTestId(W.wizardMarkup(app), 'wizard-kind-detect-result'));
const detectedMark = (app) => W.byTestId(W.wizardMarkup(app), 'wizard-kind-detected') !== null;

async function pressDetectTile(app) {
  const tile = H.findEl(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === 'wizard-kind-tile' && e.attrs['data-value'] === '');
  assert.ok(tile, 'the review offers the "Detect from the files" tile');
  await W.clickRendered(app, tile, ['#project-wizard']);
  await app.settle(20);
}

async function pressKindTile(app, value) {
  const tile = H.findEl(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === 'wizard-kind-tile' && e.attrs['data-value'] === value);
  assert.ok(tile, `the review offers the ${value} tile`);
  await W.clickRendered(app, tile, ['#project-wizard']);
  await app.settle(20);
}

// The owner picks a value in the kind select: its input and change, delegated to the wizard's root
async function chooseInSelect(app, value) {
  const el = app.el('[data-testid="wizard-kind-select"]');
  el.value = value;
  el.tagName = 'SELECT';
  el.dataset.testid = 'wizard-kind-select';
  const root = app.el('#project-wizard');
  for (const type of ['input', 'change']) {
    const ev = { type, target: el, currentTarget: root, preventDefault() {}, stopPropagation() {} };
    for (const fn of root.listeners[type] || []) await fn(ev);
  }
  await app.settle(20);
}

const hintsCalls = (app) => app.callsTo('projectInputHints').length;

test('#122 R2 the review shows no detect result before "Detect from the files" is asked', { timeout: 30000 }, async () => {
  const app = await atReview(async () => ({ detectedKind: 'frontend' }));
  assert.equal(result(app), null);
});

test('#122 R2 "Detect from the files" with the files saying frontend shows "Detected: Frontend"', { timeout: 30000 }, async () => {
  const app = await atReview(async () => ({ detectedKind: 'frontend' }));
  await pressDetectTile(app);
  assert.equal(hintsCalls(app) >= 1, true, 'the hints were read');
  assert.equal(app.callsTo('projectInputHints')[0]?.[0], W.PID, 'for the wizard\'s project');
  assert.match(String(result(app)), /^Detected: Frontend$/i);
  assert.equal(detectedMark(app), false, 'never next to wizard-kind-detected');
});

test('#122 R2 "Detect from the files" with no kind in the files (detectedKind null) says none was detected', { timeout: 30000 }, async () => {
  const app = await atReview(async () => ({ detectedKind: null }));
  await pressDetectTile(app);
  assert.equal(result(app), 'No kind detected in the files: pick one.');
});

test('#122 R2 "Detect from the files" when the files cannot be read says so', { timeout: 30000 }, async () => {
  const app = await atReview(async () => { throw new Error('ENOENT'); });
  await pressDetectTile(app);
  assert.equal(result(app), 'Could not read the files: pick one.');
});

test('#122 R2 "Detect from the files" while the files are read says it is reading', { timeout: 30000 }, async () => {
  const app = await atReview(() => new Promise(() => {}));
  await pressDetectTile(app);
  assert.equal(result(app), 'Reading the files…');
});

test('#122 R2 "Detect from the files" chosen in the kind select shows the result too', { timeout: 30000 }, async () => {
  const app = await atReview(async () => ({ detectedKind: 'frontend' }));
  await chooseInSelect(app, '');
  assert.match(String(result(app)), /^Detected: Frontend$/i);
});

test('#122 R2 a kind picked after the detection removes its result', { timeout: 30000 }, async () => {
  const app = await atReview(async () => ({ detectedKind: null }));
  await pressDetectTile(app);
  assert.notEqual(result(app), null, 'the result is shown first');
  await pressKindTile(app, 'backend');
  assert.equal(result(app), null, 'a tile picked: no result');
  await pressDetectTile(app);
  assert.notEqual(result(app), null);
  await chooseInSelect(app, 'frontend');
  assert.equal(result(app), null, 'a kind in the select: no result');
});

test('#122 R2 a kind picked while the files are read wins over the late answer', { timeout: 30000 }, async () => {
  let answer;
  const app = await atReview(() => new Promise((resolve) => { answer = resolve; }));
  await pressDetectTile(app);
  assert.equal(result(app), 'Reading the files…');
  await pressKindTile(app, 'backend');
  answer({ detectedKind: 'frontend' });
  await app.settle(20);
  assert.equal(result(app), null, 'no result once a kind is picked');
  const picked = H.findEl(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === 'wizard-kind-tile' && e.attrs['data-value'] === 'backend');
  assert.equal(String(picked?.attrs['aria-pressed']), 'true', 'backend stays picked');
});
