// #386 acceptance: the sidebar grouped by kind of work, in both interface languages; one Workflows
// entry (the Catalog, never "Definitions/Definições") and one Runs entry; the Builder opened from the
// Catalog's "New workflow"; paintNav lights the Workflows entry on the Catalog's other tabs; the header
// chips labelled ("Night watch 24/7: off", "Spent today: $0.00") with an aria-label saying the same.
// The menu structure itself (groups, order, Settings pinned) is in renderer-nav-groups-254.test.js and
// renderer-sidebar-footer-411.test.js. The page is the real one (renderer-app-harness.js, a vm sandbox).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n.js');
const { loadApp, navEntries, text } = require('../renderer-app-harness');

const I18N_DIR = path.join(__dirname, '..', '..', '..', 'shared', 'i18n');
const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${lang}.json`), 'utf8'));
const LANGS = ['en', 'pt-BR'];

// the text of a catalog entry (a plural's forms joined)
const valueText = (v) => (typeof v === 'string' ? v : Object.values(v || {}).join(' '));

// ---- the group titles -------------------------------------------------------------------------

test('the three group titles are Work/Automation/More in English and Trabalho/Automação/Mais in pt-BR', () => {
  const { GROUPS } = require('../../nav-groups.js');
  const ids = GROUPS.map((g) => g.id);
  assert.deepEqual(ids.map((id) => catalog('en')[`nav.group.${id}`]), ['Work', 'Automation', 'More']);
  assert.deepEqual(ids.map((id) => catalog('pt-BR')[`nav.group.${id}`]), ['Trabalho', 'Automação', 'Mais']);
});

test('the group titles are short, one word each, so they fit on one line (no "&" title like "PLANEJAR & PROJETAR")', () => {
  const { GROUPS } = require('../../nav-groups.js');
  for (const lang of LANGS) {
    for (const g of GROUPS) {
      const title = catalog(lang)[`nav.group.${g.id}`];
      assert.ok(title, `no ${lang} title for the "${g.id}" group`);
      assert.doesNotMatch(title, /[&\s]/, `${lang} "${g.id}" title "${title}" is more than one word`);
      assert.ok(title.length <= 12, `${lang} "${g.id}" title "${title}" is too long for one line`);
    }
  }
});

test('Work holds Projects, Backlog, Roadmap, Runs, PRs and Releases; Automation holds Workflows, Agents, Skills and Night watch', () => {
  const app = loadApp();
  const entries = navEntries(app.defs);
  const inGroup = (g) => entries.filter((e) => e.group === g).map((e) => text(e.label));
  const work = inGroup('work');
  for (const name of ['Projects', 'Backlog', 'Roadmap', 'Runs', 'PRs', 'Releases']) {
    assert.ok(work.includes(name), `"${name}" is not under Work: ${work.join(', ')}`);
  }
  const automation = inGroup('automation');
  for (const name of ['Workflows', 'Agents', 'Skills', 'Night watch']) {
    assert.ok(automation.includes(name), `"${name}" is not under Automation: ${automation.join(', ')}`);
  }
  const groups = new Set(entries.map((e) => e.group).filter(Boolean));
  assert.deepEqual([...groups].sort(), ['automation', 'more', 'work']);
});

// ---- Workflows and Runs, the Catalog ----------------------------------------------------------

test('the menu labels of the Workflows screen read "Workflows" and "Runs" (en) / "Workflows" and "Execuções" (pt-BR)', () => {
  const app = loadApp();
  const tabs = navEntries(app.defs).filter((e) => e.id === 'workflows').map((e) => e.tab).sort();
  assert.deepEqual(tabs, ['definitions', 'runs']);
  assert.deepEqual(tabs.map((tab) => catalog('en')[`nav.workflows.${tab}`]), ['Workflows', 'Runs']);
  assert.deepEqual(tabs.map((tab) => catalog('pt-BR')[`nav.workflows.${tab}`]), ['Workflows', 'Execuções']);
});

test('no menu entry is called "Definitions"/"Definições", in either language', () => {
  const app = loadApp();
  for (const lang of LANGS) {
    const cat = catalog(lang);
    for (const e of navEntries(app.defs)) {
      const key = e.tab ? `nav.${e.id}.${e.tab}` : `nav.${e.id}`;
      const label = cat[key] ?? text(e.label);
      assert.doesNotMatch(String(label), /Defini(tions|ções)/i, `${lang} menu entry ${key} reads "${label}"`);
    }
  }
});

test('the catalog is named "Catalog"/"Catálogo": no English text says "Definitions" and no pt-BR text says "Definições"', () => {
  assert.equal(catalog('en')['workflows.definitions'], 'Catalog');
  assert.equal(catalog('pt-BR')['workflows.definitions'], 'Catálogo');
  const en = Object.entries(catalog('en')).filter(([, v]) => /\bDefinitions\b/.test(valueText(v))).map(([k]) => k);
  assert.deepEqual(en, [], 'English texts still naming "Definitions"');
  const pt = Object.entries(catalog('pt-BR')).filter(([, v]) => /Definições/.test(valueText(v))).map(([k]) => k);
  assert.deepEqual(pt, [], 'pt-BR texts still naming "Definições"');
});

test('the texts that point to "Workflows › …" point to the Catalog', () => {
  for (const [lang, word] of [['en', 'Catalog'], ['pt-BR', 'Catálogo']]) {
    const paths = Object.values(catalog(lang)).map(valueText).flatMap((v) => v.match(/Workflows › [^\s›.,:]+/g) || []);
    assert.ok(paths.includes(`Workflows › ${word}`), `no ${lang} text points to "Workflows › ${word}": ${paths.join(', ')}`);
    const allowed = new Set([`Workflows › ${word}`, 'Workflows › Runs', 'Workflows › Execuções', 'Workflows › Pipelines', 'Workflows › Builder', 'Workflows › Construtor']);
    const odd = paths.filter((p) => !allowed.has(p) && /Defini/.test(p));
    assert.deepEqual(odd, [], `${lang} texts point to an old tab name`);
  }
});

test('the Catalog has a "New workflow" button that opens the Builder on its tab', async () => {
  const app = loadApp();
  await app.boot();
  assert.match(app.defs.get('workflows').markup, /data-testid="workflow-new"/, 'no "New workflow" button in the Workflows screen');
  assert.equal(catalog('en')['workflows.new_workflow'], 'New workflow');
  assert.equal(catalog('pt-BR')['workflows.new_workflow'], 'Novo workflow');
  app.run("showView('workflows'); showWorkflowsTab('definitions')");
  await app.settle();
  await app.click('#btn-wf-new');
  await app.settle(10);
  assert.equal(app.state().view, 'workflows');
  assert.equal(app.state().workflowsTab, 'builder');
});

// ---- paintNav ---------------------------------------------------------------------------------

// the sidebar's entries the page created, reachable through document.querySelectorAll('.nav-item')
// (the harness's fake DOM answers [] to every querySelectorAll)
function exposeNavItems(app) {
  const items = app.created.filter((n) => String(n.className).split(/\s+/).includes('nav-item') || n.classList.contains('nav-item'));
  const doc = app.sandbox.document;
  const before = doc.querySelectorAll;
  doc.querySelectorAll = (sel) => (sel === '.nav-item' ? items : before.call(doc, sel));
  return items;
}
const litEntries = (items) => items.filter((b) => b.classList.contains('active')).map((b) => `${b.dataset.view}:${b.dataset.tab || ''}`);

for (const [tab, lit] of [['definitions', 'workflows:definitions'], ['pipelines', 'workflows:definitions'], ['builder', 'workflows:definitions'], ['runs', 'workflows:runs']]) {
  test(`paintNav: the Workflows screen on its "${tab}" tab lights the ${lit === 'workflows:runs' ? 'Runs' : 'Workflows'} entry, and only it`, async () => {
    const app = loadApp();
    await app.boot();
    const items = exposeNavItems(app);
    assert.ok(items.length > 0, 'no .nav-item was created');
    app.run(`state.workflowsTab = ${JSON.stringify(tab)}; showView('workflows')`);
    await app.settle();
    assert.deepEqual(litEntries(items), [lit]);
  });
}

test('paintNav: Settings (pinned at the bottom) is lit when Settings is open', async () => {
  const app = loadApp();
  await app.boot();
  const items = exposeNavItems(app);
  app.run("showView('settings')");
  await app.settle();
  assert.deepEqual(litEntries(items), ['settings:']);
});

// ---- the header chips -------------------------------------------------------------------------

test('index.html: both header chips carry a visible label (the 24/7 chip and the usage widget)', () => {
  for (const file of ['apps/web/renderer/index.html', 'apps/desktop/renderer/index.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', file), 'utf8');
    const chip = html.match(/<button id="occupancy-chip"[\s\S]*?<\/button>/)?.[0] || '';
    assert.match(chip, /data-i18n="occupancy_chip\.name"/, `${file}: the 24/7 chip has no label`);
    assert.doesNotMatch(chip, /24\/7 · /, `${file}: the 24/7 chip still reads "24/7 · …"`);
    const usage = html.match(/<button id="usage-widget"[\s\S]*?<\/button>/)?.[0] || '';
    assert.match(usage, /data-i18n="usage_widget\.spent_today_label"/, `${file}: the usage widget has no "Spent today" label`);
  }
});

test('the chip labels in both languages: "Night watch 24/7:" / "Spent today:" (en), "Vigília 24/7:" / "Gasto hoje:" (pt-BR)', () => {
  assert.equal(catalog('en')['occupancy_chip.name'], 'Night watch 24/7:');
  assert.equal(catalog('en')['usage_widget.spent_today_label'], 'Spent today:');
  assert.equal(catalog('pt-BR')['occupancy_chip.name'], 'Vigília 24/7:');
  assert.equal(catalog('pt-BR')['usage_widget.spent_today_label'], 'Gasto hoje:');
});

test('the 24/7 chip before any run reads "off" and its aria-label starts with "Night watch 24/7: off"', async () => {
  const app = loadApp({ api: { getOccupancy: async () => ({ empty: true }) } });
  await app.boot();
  app.run('window.OccupancyChip.stop(); window.OccupancyChip.refresh()');
  await app.settle(10);
  const chip = app.el('#occupancy-chip');
  assert.equal(chip.querySelector('.occ-text').textContent, 'off');
  assert.match(String(chip.getAttribute('aria-label')), /^Night watch 24\/7: off/);
});

test('the 24/7 chip with figures shows the percentage, its aria-label "Night watch 24/7: 87%, …"', async () => {
  const app = loadApp({ api: { getOccupancy: async () => ({ occupancy: 0.87, activeHours: 20.9, idleNowMinutes: 12, running: false }) } });
  await app.boot();
  app.run('window.OccupancyChip.stop(); window.OccupancyChip.refresh()');
  await app.settle(10);
  const chip = app.el('#occupancy-chip');
  assert.equal(chip.querySelector('.occ-text').textContent, '87%');
  assert.match(String(chip.getAttribute('aria-label')), /^Night watch 24\/7: 87%/);
});

test('the usage widget shows "Spent today" as a cost (I18n.formatCost) and an aria-label that says the same', async () => {
  const app = loadApp();
  await app.boot();
  app.run(`state.usage = { month: '2026-12', totals: { month: { tokens: { total: 1200 }, costUsd: 3 } }, spending: { day: { spentUsd: 1.5 } } };
    state.usageError = null; renderUsageWidget();`);
  await app.settle();
  assert.equal(app.el('#usage-widget-spent').textContent, '$1.50');
  const label = String(app.el('#usage-widget').getAttribute('aria-label'));
  assert.match(label, /^Spent today: \$1\.50\. Month: /);
});

test('pt-BR: the usage widget aria-label reads "Gasto hoje: US$ 1,50. Mês: …"', async (t) => {
  I18n.setLanguage('pt-BR');
  t.after(() => I18n.setLanguage('en'));
  const app = loadApp();
  await app.boot();
  app.run("(window.I18n || I18n).setLanguage('pt-BR')");
  app.run(`state.usage = { month: '2026-12', totals: { month: { tokens: { total: 1200 }, costUsd: 3 } }, spending: { day: { spentUsd: 1.5 } } };
    state.usageError = null; renderUsageWidget();`);
  await app.settle();
  const spent = app.el('#usage-widget-spent').textContent.replace(/\s/g, ' ');
  assert.equal(spent, 'US$ 1,50');
  assert.match(String(app.el('#usage-widget').getAttribute('aria-label')).replace(/\s/g, ' '), /^Gasto hoje: US\$ 1,50\. Mês: /);
});
