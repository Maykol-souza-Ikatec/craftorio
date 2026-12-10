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
//   over the message that stands in for the scene. With no scene (data-scene="none") what acts on the
//   drawing itself (the camera's buttons, the hint) is hidden; the panels that work without a scene stay
//   in the side columns and the message takes the column between them.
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

// #515: the horizontal extent [x0, x1] of an absolutely positioned box in a city W px wide, from the
// cascaded left / right / width / inset (calc, min, max and var() evaluated; a % of the city's width)
function spanOf(sheet, el, W) {
  const raw = (prop) => sheet.declared(el, prop);
  const len = (expr) => {
    let e = String(expr);
    for (let n = 0; /var\(/.test(e) && n < 10; n++) e = e.replace(/var\((--[\w-]+)\)/g, (_, v) => `(${sheet.declared(el, v)})`);
    e = e.replace(/calc\(/g, '(').replace(/\bmin\(/g, 'Math.min(').replace(/\bmax\(/g, 'Math.max(')
      .replace(/(-?[\d.]+)%/g, (_, n) => `(${n}*${W}/100)`).replace(/(-?[\d.]+)px/g, '$1');
    assert.match(e, /^[\d\s.+\-*/(),Mathinmax]*$/, `a length the test can evaluate: ${expr}`);
    return Function(`return ${e}`)();
  };
  const parts = (v) => { const out = []; let depth = 0, cur = ''; for (const ch of String(v)) { if (ch === '(') depth++; if (ch === ')') depth--; if (/\s/.test(ch) && !depth) { if (cur) out.push(cur); cur = ''; } else cur += ch; } if (cur) out.push(cur); return out; };
  const inset = raw('inset') ? parts(raw('inset')) : null;
  const side = (name, i) => { const v = raw(name); if (v && v !== 'auto') return len(v); if (inset) { const k = [[0], [0, 1], [0, 1, 2], [0, 1, 2, 3]][inset.length - 1]; const four = [inset[0], inset[k[1] ?? 0], inset[k[2] ?? 0], inset[k[3] ?? k[1] ?? 0]]; return len(four[i]); } return null; };
  const left = side('left', 3);
  const right = side('right', 1);
  const width = raw('width') && raw('width') !== 'auto' ? len(raw('width')) : raw('max-width') ? len(raw('max-width')) : null;
  if (left != null && right != null && (width == null || inset)) return [left, W - right];
  if (left != null && width != null) return [left, left + width];
  if (right != null && width != null) return [W - right - width, W - right];
  throw new Error(`no horizontal extent for ${describe(el)}`);
}

test('#515 Code › City without WebGL: only what acts on the drawing is hidden, the panels people use stay beside the message, none over it', async () => {
  const { facts, answer } = cityAnswer();
  const page = await pageIn('pt-BR', { architectureCity: async () => JSON.parse(JSON.stringify(answer)) });
  page.sandbox.__facts = facts;
  page.run('window.Element.prototype.getContext = () => null'); // a window without WebGL
  page.run('window.__city = ProjectCity.create({ projectId: "p1", name: "fixture", onAnalyze: () => {} }); document.body.appendChild(__city.el); ProjectCityConnections.attach(__city); __city.update({ facts: { state: "ok", model: __facts } })');
  await settle(30);
  const html = page.run('__city.el.outerHTML');
  // the agents' panel (the city's child, project-city-agents.js) only comes with a run in progress: the same city with it
  const doc = parseHtml(html.replace(/<\/div>\s*$/, '<div class="r3d-card pca"></div></div>'));
  const all = elements(doc);
  const byClass = (cls) => all.find((e) => e.classes.has(cls));
  const message = all.find((e) => e.attrs['data-testid'] === 'project-city-message');
  assert.ok(message, 'the message that WebGL is not available stands in for the scene');
  assert.ok(all.find((e) => e.attrs['data-testid'] === 'project-city-header'), 'the city was read and its HUD drawn');
  const sheet = styleSheet(['run3d.css', 'views/project/project-city-agents.css', 'views/project/project-city-impact.css', 'views/project/project-city.css']);
  const ON_SCENE = ['r3d-zoom', 'r3d-hint'];
  const PANELS = ['pc-left', 'pc-legend', 'pcc', 'r3d-detail', 'pca'];
  assert.deepEqual([...ON_SCENE, ...PANELS].filter((cls) => !byClass(cls)), [], 'the camera\'s buttons, the hint, the left column, the legend, the connections panel, the pinned card and the agents are in the markup');
  const shownOnScene = ON_SCENE.map(byClass).filter((e) => shownIn(sheet, e)).map((e) => describe(e));
  assert.deepEqual(shownOnScene, [], `with no scene, these act on nothing and should be hidden:\n${shownOnScene.join('\n')}`);
  const hiddenPanels = PANELS.map(byClass).filter((e) => !shownIn(sheet, e)).map((e) => describe(e));
  assert.deepEqual(hiddenPanels, [], `these panels work without a scene and should stay:\n${hiddenPanels.join('\n')}`);
  assert.ok(shownIn(sheet, all.find((e) => e.attrs['data-testid'] === 'project-city-header')), 'the header stays');
  for (const W of [1060, 900, 720]) { // the tab at 1366 px, and narrower windows
    const msg = spanOf(sheet, message, W);
    assert.ok(msg[1] - msg[0] >= 180, `at ${W}px the message keeps a readable column: ${Math.round(msg[1] - msg[0])}px`);
    for (const cls of PANELS) {
      const [a, b] = spanOf(sheet, byClass(cls), W);
      assert.ok(b <= msg[0] || a >= msg[1], `at ${W}px .${cls} [${Math.round(a)}, ${Math.round(b)}] is drawn over the message [${Math.round(msg[0])}, ${Math.round(msg[1])}]`);
    }
  }
});
