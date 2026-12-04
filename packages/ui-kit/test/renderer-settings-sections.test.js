// Settings as a page of sections (the app's Settings, in the pattern of the project's Settings #267).
// Seam: the Settings markup (packages/ui-kit/views/settings/settings-markup.js window.SettingsMarkup, drawn in a vm
// with the real select.js and the English catalog, as renderer-settings-modes-215.test.js does).
//
// Contract:
// - the menu (data-testid="settings-tabs") lists eleven sections in order, each a button .settings-tab[data-stab]
//   named by its label alone (aria-label), with an icon and a summary (data-testid="settings-summary-<id>"); the
//   first is open (aria-current="page");
// - every section has its page (data-spage), all hidden but the first; no page without a menu item;
// - each setting is in its section: the page of an input, by its id or data-setting;
// - a long description shows its first sentence, the rest behind "more" (the details.help-more after it), all of
//   it still there;
// - both catalogs name every section, summary, lead and menu caption;
// - opening a section (settings.js showSettingsTab) shows it from its top, whatever the scroll of the one before.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { t } = require('./settings-source-329');
const { elements, visibleText } = require('./page-pieces');
const { t: translate } = require('@craftorio/shared/i18n');

const DIR = path.join(__dirname, '..', 'views', 'settings');
const SECTIONS = ['general', 'interface', 'notifications', 'agents', 'execution', 'backlog', 'budget', 'oracle', 'data', 'advanced', 'about'];

function drawnMarkup() {
  const sandbox = { t, selfHealingHtml: () => '', appUpdateHtml: () => '', console };
  sandbox.window = sandbox;
  sandbox.Select = require('../select');
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(DIR, 'settings-markup.js'), 'utf8'), sandbox);
  return String(sandbox.SettingsMarkup());
}
const hasClass = (el, c) => String(el.attrs.class || '').split(/\s+/).includes(c);
const pageOf = (el) => { for (let n = el?.parent; n; n = n.parent) if ('data-spage' in n.attrs) return n.attrs['data-spage']; return null; };

test('the menu lists the eleven sections in order, each with a label, an icon and a summary; the first is open', () => {
  const all = elements(drawnMarkup());
  const tabs = all.filter((e) => e.name === 'button' && hasClass(e, 'settings-tab'));
  assert.deepEqual(tabs.map((e) => e.attrs['data-stab']), SECTIONS);
  for (const tab of tabs) {
    const id = tab.attrs['data-stab'];
    assert.equal(tab.attrs['aria-label'], t(`settings.tabs.${id}`).replace('&amp;', '&'), `${id}: named by its label alone`);
    assert.match(tab.inner, /<svg[^>]*aria-hidden="true"/, `${id}: an icon`);
    const summary = elements(tab.outer).find((e) => e.attrs['data-testid'] === `settings-summary-${id}`);
    assert.ok(summary && visibleText(summary.inner).length > 5, `${id}: a summary`);
    assert.equal(tab.attrs['aria-current'], id === 'general' ? 'page' : undefined, `${id}: aria-current`);
  }
});

test('every section has its page, hidden but the first', () => {
  const pages = elements(drawnMarkup()).filter((e) => 'data-spage' in e.attrs);
  assert.deepEqual(pages.map((e) => e.attrs['data-spage']), SECTIONS);
  for (const page of pages) assert.equal(hasClass(page, 'hidden'), page.attrs['data-spage'] !== 'general', page.attrs['data-spage']);
});

test('each setting is in its section', () => {
  const all = elements(drawnMarkup());
  const byId = (id) => all.find((e) => e.attrs.id === id);
  const bySetting = (name) => all.find((e) => e.attrs['data-setting'] === name);
  const where = {
    general: ['set-ws-path', 'set-time-zone-now', 'set-language'],
    interface: ['set-cost-unit', 'set-voice'],
    notifications: ['set-notif-retention', 'set-phone'],
    agents: ['set-orchestrator', 'set-tools', 'set-fallbacks', 'set-accounts', 'set-model-limits'],
    execution: ['set-engine', 'set-concurrency', 'set-memory-guard', 'set-triggers'],
    backlog: ['set-backlog-platform', 'set-prioritize-mode', 'set-live-cap'],
    budget: ['set-budget-day', 'set-budget-night', 'set-live-budget', 'set-oracle-budget'],
    oracle: ['set-oracle-self-healing-row', 'set-app-update-row', 'set-oracle-wake', 'set-oracle-compact', 'set-oracle-park'],
    data: ['set-ws-folders', 'btn-index-rebuild', 'btn-deps-clear', 'btn-build-clear'],
    advanced: ['set-control-status', 'set-findings-list'],
    about: ['set-about'],
  };
  for (const [section, ids] of Object.entries(where)) for (const id of ids) assert.equal(pageOf(byId(id)), section, `#${id}`);
  const settings = {
    interface: ['openRunOnStart', 'confirmStop', 'showOccupancyChip', 'cityGlow', 'askInstallLizard'],
    notifications: ['notifyRuns', 'notifySessions', 'notifyPO', 'notifyOracle'],
    advanced: ['simulationMode', 'developerMode', 'controlChannel', 'findingsButton'],
  };
  for (const [section, names] of Object.entries(settings)) for (const name of names) assert.equal(pageOf(bySetting(name)), section, name);
});

test('a long description shows its first sentence, the rest behind "more", and loses none of its text', () => {
  const html = drawnMarkup();
  const pairs = [...html.matchAll(/<span>([^<>]+)<\/span><details class="help-more"><summary[^>]*>more<\/summary><p[^>]*>([^<>]+)<\/p><\/details>/g)];
  assert.ok(pairs.length > 5, `several long descriptions (got ${pairs.length})`);
  const texts = new Set(Object.values(require('@craftorio/shared/i18n/en.json')));
  for (const [, first, rest] of pairs) {
    assert.ok(texts.has(`${first} ${rest}`), `the two parts are the catalog's text: ${first}`);
    assert.match(first, /[.!?]$/, `a whole sentence: ${first}`);
    assert.ok(rest.length >= 40, `a rest worth hiding: ${rest}`);
  }
});

test('both catalogs name every section, its summary, its lead and the menu captions', () => {
  for (const lang of ['en', 'pt-BR']) {
    const keys = [
      ...SECTIONS.flatMap((id) => [`settings.tabs.${id}`, `settings.summary.${id}`, ...(id === 'agents' ? [] : [`settings.lead.${id}`])]),
      'settings.nav.app', 'settings.nav.factory', 'settings.nav.system', 'settings.nav.label', 'common.more',
    ];
    for (const key of keys) assert.notEqual(translate(key, {}, lang), key, `${lang}: ${key}`);
  }
});

// the owner's finding (2026-12-04): a section opened from the menu showed where the one before it was scrolled to
test('opening a section from the menu shows it from its top', () => {
  const src = fs.readFileSync(path.join(DIR, 'settings.js'), 'utf8');
  const fn = /function showSettingsTab\(name\) \{[\s\S]*?\n\}/.exec(src);
  assert.ok(fn, 'settings.js has showSettingsTab(name)');
  const el = (data) => ({ dataset: data, hidden: false, attrs: {}, classList: { toggle(c, on) { if (c === 'hidden') el.last = on; } }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } });
  const tabs = SECTIONS.map((id) => el({ stab: id }));
  const pages = SECTIONS.map((id) => { const p = el({ spage: id }); p.classList = { toggle: (c, on) => { p.hidden = on; } }; return p; });
  const body = { scrollTop: 640 };
  const sandbox = {
    document: { querySelectorAll: (sel) => (sel === '.settings-tab' ? tabs : pages), querySelector: (sel) => (sel === '.settings-body' ? body : null) },
    renderTools() {}, renderAbout() {}, window: { PhoneGatesSettings: { render() {} } },
  };
  vm.createContext(sandbox);
  vm.runInContext(`${fn[0]}\nshowSettingsTab('oracle');`, sandbox);
  assert.equal(body.scrollTop, 0, 'the section starts at its top');
  assert.deepEqual(pages.filter((p) => !p.hidden).map((p) => p.dataset.spage), ['oracle']);
  assert.equal(tabs.find((b) => b.dataset.stab === 'oracle').attrs['aria-current'], 'page');
  vm.runInContext("showSettingsTab('phone');", sandbox);
  assert.deepEqual(pages.filter((p) => !p.hidden).map((p) => p.dataset.spage), ['notifications'], 'the old Phone gates tab is in Notifications');
});
