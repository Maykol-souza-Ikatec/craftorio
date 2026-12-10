// #122: three small bugs of the New project wizard (fronts/build/views/projects/project-wizard.js and its siblings).
// Acceptance tests, written before the fix, on the real page (packages/ui-kit/test/renderer-app-harness.js, through
// project-wizard-helpers.js).
//
// G1 (step 2, Import a repository): right after filtering the repository list, the first click on a repository was
//   lost. In a browser, pressing the mouse on a listed repository blurs the filter box (#wizard-repo-filter), which fires
//   its `change`; the wizard's change listener redraws the list (#wizard-repo-slot), so the pressed button is replaced
//   before the mouse is released and the browser delivers no click. The fake DOM keeps no nodes, so the test plays the
//   browser's order itself: pointerdown / mousedown on the option, then the filter's change / blur / focusout, then the
//   click, delivered only when neither the list (#wizard-repo-slot) nor the wizard (#project-wizard) was written in
//   between (a write of innerHTML replaces the pressed node). Expected: the repository is picked (the URL field holds its
//   https URL), whether the fix keeps the node or picks on the press.
// U2 (Import from any git URL): a local path (a folder path or a file:// URL) lit the GitHub tile of the platform
//   toggle (the default platform). Expected: a local path lights no platform tile, neither GitHub nor GitLab (a "Local"
//   tile may exist; it is not required). A tile is read as lit from aria-pressed="true" or the class `active`: from the
//   fake element afterRepoInput updates in place, or from the markup when the wizard was drawn again since the typing.
// R2 (Review step): the "Detect from the files" tile (wizard-kind-tile data-value="") ran and showed no result.
//   Expected: after the click the screen shows what was found, or that nothing was found. Read as: an element
//   data-testid="wizard-detect-result" with some visible text, or (without that element) a change of the project
//   card's visible text (wizard-review-project); for the "nothing found" case the result's text (or the card's new
//   text) matches /nothing|no .*(found|detected)|not found|could not|couldn't|unable/i.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const clone = (x) => JSON.parse(JSON.stringify(x));

// Fires `types` on a fake element: its own handlers, then the wizard root's delegated ones
async function fire(app, el, types) {
  const root = app.el('#project-wizard');
  for (const type of types) {
    for (const node of [el, root]) {
      const ev = { type, target: el, currentTarget: node, button: 0, preventDefault() {}, stopPropagation() {} };
      if (node === el) await el[`on${type}`]?.(ev);
      for (const fn of node.listeners[type] || []) await fn(ev);
    }
  }
  await app.settle(5);
}

// Counts the writes of innerHTML into the wizard's root and into the repository list's slot
function countWrites(app) {
  const counts = { root: 0, slot: 0 };
  const hook = (el, key) => {
    let html = String(el.innerHTML || '');
    Object.defineProperty(el, 'innerHTML', {
      configurable: true,
      enumerable: true,
      get: () => html,
      set: (v) => { html = String(v); counts[key] += 1; },
    });
  };
  hook(W.existing(app, 'project-wizard'), 'root');
  hook(app.el('#wizard-repo-slot'), 'slot');
  return counts;
}

// ---- G1: a click right after filtering --------------------------------------------------------------

const ACCOUNTS = [{ provider: 'github', cli: 'gh', installed: true, signedIn: true, account: 'eduardogalbiati' }];
const NAMES = ['eduardogalbiati/multiagent', 'acme/ai-memory', 'eduardogalbiati/pharmaged', 'acme/shop', 'eduardogalbiati/dotfiles', 'acme/blog', 'eduardogalbiati/FreeMyTvWebOS'];
const REPOS = { github: NAMES.map((name, i) => ({ name, private: false, updatedAt: new Date(Date.parse('2026-11-19T10:00:00Z') - i * 86400000).toISOString() })) };
const FREEMY = 'eduardogalbiati/FreeMyTvWebOS';
const FREEMY_URL = `https://github.com/${FREEMY}`;

const optionOf = (html, repo) => H.findEl(html, (e) => e.attrs['data-testid'] === 'wizard-repo-option' && e.attrs['data-repo'] === repo);
const listHtml = (app) => `${W.wizardMarkup(app)}\n${String(app.el('#wizard-repo-slot').innerHTML || '')}`;
const repoFieldValue = (app) => String(H.findEl(W.wizardMarkup(app), (e) => e.attrs.id === 'wizard-repo')?.attrs.value ?? '');

// The owner presses the mouse on a rendered option and releases it, as a browser orders the events
async function pressAndRelease(app, el, focused) {
  const counts = countWrites(app);
  const target = app.el('[data-test-press-122]');
  for (const [k, v] of Object.entries(el.attrs)) {
    if (k.startsWith('data-')) target.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    else if (k !== 'id') target.attrs[k] = v;
  }
  target.tagName = el.name.toUpperCase();
  await fire(app, target, ['pointerdown', 'mousedown']);
  // the press moves the focus: the filter box blurs, its value changed since it got the focus
  await fire(app, focused, ['change', 'blur', 'focusout']);
  const replaced = counts.root > 0 || counts.slot > 0;
  if (!replaced) await W.clickRendered(app, el, ['#project-wizard']); // the pressed node is still there: the click lands
  return { replaced };
}

test('#122 G1 a click on a repository right after filtering the list picks it (the first click is not lost)', { timeout: 30000 }, async () => {
  const app = await W.opened({ accounts: ACCOUNTS, repos: REPOS });
  await W.toRepository(app);
  assert.equal(W.currentStep(app), 'repository');
  const filter = app.el('#wizard-repo-filter');
  filter.value = 'freemy';
  filter.tagName = 'INPUT';
  filter.dataset.testid = 'wizard-repo-filter';
  await fire(app, filter, ['input']); // typing: input events only, the change comes at the blur
  const option = optionOf(listHtml(app), FREEMY);
  assert.ok(option, 'the filtered list offers FreeMyTvWebOS');
  const { replaced } = await pressAndRelease(app, option, filter);
  assert.equal(repoFieldValue(app), FREEMY_URL,
    `the repository is picked by the first click${replaced ? ' (the list was redrawn between the press and the release: the browser drops that click)' : ''}`);
});

// ---- U2: a local path lights no platform tile ---------------------------------------------------------

async function atGitUrl() {
  const app = await W.opened({ accounts: ACCOUNTS, repos: REPOS });
  await W.press(app, 'wizard-source-git-url');
  assert.equal(W.currentStep(app), 'repository', 'Import from any git URL opens step 2');
  return app;
}

// Types a URL into #wizard-repo; gives lit(id): whether that platform tile is lit now
async function typeUrl(app, value) {
  const root = W.existing(app, 'project-wizard');
  const before = String(root.innerHTML || '');
  await W.typeInto(app, '#wizard-repo', value);
  const drawn = String(root.innerHTML || '') !== before;
  return (id) => {
    const el = W.existing(app, `wizard-provider-${id}`);
    if (!drawn && el && 'aria-pressed' in el.attrs) return el.attrs['aria-pressed'] === 'true' || el.classList.contains('active');
    const tile = H.findEl(W.wizardMarkup(app), (e) => e.attrs['data-act'] === 'provider' && e.attrs['data-provider'] === id);
    return !!tile && (tile.attrs['aria-pressed'] === 'true' || W.classesOf(tile).includes('active'));
  };
}

for (const local of ['/home/x/repo', 'C:\\code\\repo', 'file:///home/x/repo']) {
  test(`#122 U2 a local path (${JSON.stringify(local)}) lights neither the GitHub nor the GitLab tile`, { timeout: 30000 }, async () => {
    const app = await atGitUrl();
    const lit = await typeUrl(app, local);
    assert.equal(lit('github'), false, 'the GitHub tile is not lit for a local path');
    assert.equal(lit('gitlab'), false, 'the GitLab tile is not lit for a local path');
  });
}

test('#122 U2 guard: a gitlab.com URL lights GitLab, not GitHub', { timeout: 30000 }, async () => {
  const app = await atGitUrl();
  const lit = await typeUrl(app, 'https://gitlab.com/acme/app');
  assert.equal(lit('gitlab'), true);
  assert.equal(lit('github'), false);
});

// ---- R2: "Detect from the files" shows what it found ----------------------------------------------------

const PID = W.PID;
const CLI_OK = W.CLI_OK;
const NO_KIND = {
  projectId: PID, status: 'analyzed', cli: CLI_OK,
  jobs: W.jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile: { mode: 'remote', ci: 'release', tests: 'unit' } }, projectMap: { status: 'done' }, ranking: { status: 'done' } }),
};
const facts = (languages) => ({
  state: 'ok',
  exclude: [],
  model: { files: languages.length ? [{ file: 'src/main.rs', lines: 823, commits: 4, language: 'rust' }] : [], languages, danger_zone: [], complexity: { metric: 'cyclomatic', tool: 'test' } },
});
const RUST = [{ language: 'Rust', lines: 823, files: 40 }, { language: 'Markdown', lines: 177, files: 9 }];
const CITY = { state: 'ok', model: { grouping: 'folders', districts: [{ id: 'src', name: 'src', buildings: [{ file: 'src/main.rs' }] }] }, validation: null, refresh: { suggested: false, unmatchedShare: 0, newFolders: [] }, mapRun: null };
const REPORT_VIEW = { report: { id: 'r1', date: '2026-10-20T10:00:00Z', head: null, simulated: true, report: { summary: 'A tool.', areas: [], findings: [] } }, previousId: null, gone: [], runsSince: 0, findings: [] };

async function atReview(languages) {
  const app = await W.atAnalysis({
    api: {
      architectureCity: async () => clone(CITY),
      architectureFacts: async () => clone(facts(languages)),
      architectureReport: async () => clone(REPORT_VIEW),
      getBacklog: async () => ({ issues: [] }),
      refactorProposals: async () => [],
    },
  });
  await W.press(app, 'wizard-workflows-choice-analyze');
  await W.emit(app, NO_KIND);
  await W.press(app, 'wizard-next');
  assert.equal(W.currentStep(app), 'review', 'the wizard is on the review step');
  await app.settle(20);
  return app;
}

const projectText = (app) => H.visibleText(W.byTestId(W.wizardMarkup(app), 'wizard-review-project')?.inner || '').replace(/\s+/g, ' ').trim();
const detectResult = (app) => {
  const el = W.byTestId(W.wizardMarkup(app), 'wizard-detect-result');
  return el ? H.visibleText(el.inner).replace(/\s+/g, ' ').trim() : null;
};

async function pressDetect(app) {
  const tile = H.findEl(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === 'wizard-kind-tile' && e.attrs['data-value'] === '');
  assert.ok(tile, 'the review offers the "Detect from the files" tile (no kind known)');
  await W.clickRendered(app, tile, ['#project-wizard']);
  await app.settle(20);
}

const NOTHING = /nothing|no .*(found|detected)|not found|could not|couldn't|unable/i;

test('#122 R2 "Detect from the files" shows a result once clicked', { timeout: 30000 }, async () => {
  const app = await atReview(RUST);
  const before = projectText(app);
  await pressDetect(app);
  const result = detectResult(app);
  if (result !== null) assert.notEqual(result, '', 'wizard-detect-result says what was found');
  else assert.notEqual(projectText(app), before, 'the project card shows something new after "Detect from the files" (no wizard-detect-result either)');
});

test('#122 R2 "Detect from the files" with nothing to find says that nothing was found', { timeout: 30000 }, async () => {
  const app = await atReview([]);
  const before = projectText(app);
  await pressDetect(app);
  const result = detectResult(app);
  if (result !== null) assert.match(result, NOTHING);
  else {
    const after = projectText(app);
    assert.equal(!NOTHING.test(before) && NOTHING.test(after), true, `the project card says nothing was found after the click; it reads: ${after}`);
  }
});
