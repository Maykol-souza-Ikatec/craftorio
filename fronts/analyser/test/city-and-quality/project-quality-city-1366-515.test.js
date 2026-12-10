// #515: a project's page at 1366 px, the most common laptop width.
// - Summary › Recent runs: each run is one <button class="pv-sum-run"> and its title (runTitleHtml)
//   carries the rename pencil, another <button>. A browser's parser never nests buttons: the inner
//   <button> start tag closes the row, so the pencil and the run's workflow and date fall out of it
//   (the pencil on a 16 px line of its own, the date closer to the next run than to its own).
// - Runs: the run list's row (ui-kit run-list.js runListRow) is a grid with fixed 70 px Tokens and Cost
//   tracks and its .pr-meta cells are nowrap (style.css), so "81,9k tokens" runs into the "›" chevron.
// - Summary › Reports: a report's status badge ("Desatualizado · 6 commits desde") wrapped in two lines
//   beside the name and cut the name ("churn-compl…"); it now stays one line and goes under the name.
// - Quality › Git numbers › Hotspots: the table's columns need more than the 1060 px the tab has
//   at 1366 px (the issue's measure), so Complexity, Worst function and Quadrant only show with a
//   horizontal scroll; the File cell's max-width (420 px) does not hold in a table.
// - Code › City without WebGL: the legend, the "Most connected" panel and the camera's buttons were drawn
//   over the message that stands in for the scene; with no scene (data-scene="none") they are hidden.
// - Settings › Workflows › Workflow per issue type: in the Mode cell a word wider than its tile, or the
//   workflow file the row fills, ran over the next tile and the "What it proves" column.
// Seams: the whole page (packages/ui-kit/test/agent-chat-page-harness.js), ProjectSummary.show,
// runListRow, ProjectHealth.show, ProjectCity.create and WorkflowTiles.tiles with the api answers faked;
// the rendered markup measured with no browser by packages/ui-kit/test/css-layout.js (a fixed width per
// character), as #513 does.
// (Split by module, #241: Summary, Runs and Settings are in
// fronts/build/test/projects/project-1366-515.test.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const { parseHtml, styleSheet, layoutOf, elements, textOf, describe } = require('@craftorio/ui-kit/test/css-layout.js');

const TAB_WIDTH = 1060; // the Quality tab's content box at 1366 px, as the issue measured it
test.afterEach(() => I18n.setLanguage('en'));

async function pageIn(lang, api = {}) {
  const page = await loadPage({ api: { getSettings: async () => ({}), ...api } });
  page.sandbox.__lang = lang;
  page.run('InterfaceLanguage.apply({ language: { interface: __lang } })');
  await settle(20);
  assert.equal(page.run('I18n.getLanguage()'), lang);
  return page;
}

const LONG = 'packages/engine/service/handlers/architecture.js';
const hot = (i, extra = {}) => ({
  file: i ? `packages/engine/domains/workflow/schedule${i}.js` : LONG, language: 'JavaScript', lines: 1840 - i * 10, commits: 96 - i,
  rank: i + 1, co_change: { file: 'packages/engine/domains/workflow/scheduler.test.js', share: 0.62 }, complexity: 140 - i, worst: 38, quadrant: 'Danger Zone', ...extra,
});
const MODEL = {
  branch: 'main', head: { commit: '4'.repeat(40), date: '2026-12-08T12:00:00Z' }, commits: 812, shallow: false, include_mass: true, mass_changes: [],
  window: { since: null, until: null }, excluded: {}, languages: [], frames: [],
  complexity: { status: 'measured', tool: 'lizard', metric: 'cyclomatic' },
  files: [hot(0), hot(1), hot(2)],
};
MODEL.danger_zone = MODEL.files.map((r) => r.file);

test(`#515 Quality › Hotspots: the table's columns fit the ${TAB_WIDTH} px the tab has at 1366 px (pt-BR)`, async () => {
  const page = await pageIn('pt-BR', {
    architectureFacts: async () => ({ state: 'ok', model: JSON.parse(JSON.stringify(MODEL)), exclude: [], gate: [] }),
    listArchitectureReports: async () => [],
    refactorProposals: async () => [],
  });
  page.run('window.__hbox = document.createElement("div"); document.body.appendChild(__hbox); ProjectHealth.show("p1", __hbox)');
  await settle(30);
  const doc = parseHtml(page.run('__hbox.innerHTML'));
  const table = elements(doc).find((e) => e.attrs['data-testid'] === 'architecture-hotspots');
  assert.ok(table, 'the Hotspots table is drawn (data-testid="architecture-hotspots")');
  const sheet = styleSheet(['style.css', 'views/analytics/analytics.css', 'views/project/project.css']); // index.html's order
  const L = layoutOf(sheet);
  const rows = elements(table).filter((e) => e.tag === 'tr');
  const cols = [];
  for (const tr of rows) tr.children.filter((c) => c.tag === 'td' || c.tag === 'th').forEach((cell, i) => { cols[i] = Math.max(cols[i] || 0, L.minContent(cell)); });
  assert.equal(cols.length, 8, 'the measured table has 8 columns (with Complexity, Worst function and Quadrant)');
  const heads = rows[0].children.filter((c) => c.tag === 'th').map((th) => textOf(th).trim());
  const need = cols.reduce((a, b) => a + b, 0);
  const detail = heads.map((h, i) => `${h} ${Math.round(cols[i])}px`).join(', ');
  assert.ok(need <= TAB_WIDTH, `the table needs ${Math.round(need)}px in ${TAB_WIDTH}px: its last columns only show with a horizontal scroll\n${detail}`);
});

// shown: neither the element nor one of its parents is display: none
const shownIn = (sheet, el) => { for (let p = el; p && p.tag && p.tag !== '#root'; p = p.parent) if (sheet.computed(p).display === 'none') return false; return true; };

const CITY_FILES = [
  { path: 'src/engine/run.js', lines: 100 }, { path: 'src/engine/queue.js', lines: 40 },
  { path: 'src/engine/gates.js', lines: 30 }, { path: 'docs/a.md', lines: 5 }, { path: 'tools/x.py', lines: 9 },
];
function cityAnswer() {
  const { buildModel } = require('@craftorio/shared/architecture-model');
  const { buildCity } = require('@craftorio/shared/city-model');
  const hash = '15'.repeat(20);
  const facts = buildModel({
    head: { commit: hash, date: '2026-12-08T12:00:00Z' }, branch: 'main', shallow: false, window: { since: null, until: null },
    files: CITY_FILES.map((f) => ({ ...f })), log: `\x01${hash} 2026-12-08T12:00:00Z\n\n${CITY_FILES.map((f) => `A\t${f.path}`).join('\n')}\n`,
    ignoreRevs: [], attributes: '', exclude: [], includeMass: true, complexity: null,
  });
  return { facts, answer: { state: 'ok', ...buildCity({ plan: null, facts }) } };
}

test('#515 Code › City without WebGL: no panel that acts on the scene is drawn over the message that stands in for it', async () => {
  const { facts, answer } = cityAnswer();
  const page = await pageIn('pt-BR', { architectureCity: async () => JSON.parse(JSON.stringify(answer)) });
  page.sandbox.__facts = facts;
  page.run('window.Element.prototype.getContext = () => null'); // a window without WebGL
  page.run('window.__city = ProjectCity.create({ projectId: "p1", name: "fixture", onAnalyze: () => {} }); document.body.appendChild(__city.el); ProjectCityConnections.attach(__city); __city.update({ facts: { state: "ok", model: __facts } })');
  await settle(30);
  const doc = parseHtml(page.run('__city.el.outerHTML'));
  const all = elements(doc);
  assert.ok(all.find((e) => e.attrs['data-testid'] === 'project-city-message'), 'the message that WebGL is not available stands in for the scene');
  assert.ok(all.find((e) => e.attrs['data-testid'] === 'project-city-header'), 'the city was read and its HUD drawn');
  const sheet = styleSheet(['run3d.css', 'views/project/project-city-agents.css', 'views/project/project-city-impact.css', 'views/project/project-city.css']);
  const PANELS = ['pc-legend', 'pcc', 'r3d-zoom', 'r3d-hint'];
  const drawn = PANELS.map((cls) => all.find((e) => e.classes.has(cls)));
  assert.deepEqual(PANELS.filter((_, i) => !drawn[i]), [], 'the legend, the connections panel, the camera\'s buttons and the hint are in the markup');
  const over = drawn.filter((e) => shownIn(sheet, e)).map((e) => describe(e));
  assert.deepEqual(over, [], `with no scene, these panels cover the message and act on nothing:\n${over.join('\n')}`);
  assert.ok(shownIn(sheet, all.find((e) => e.attrs['data-testid'] === 'project-city-header')), 'the header stays');
});
