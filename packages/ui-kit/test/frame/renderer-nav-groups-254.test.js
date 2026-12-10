// #254 Menu by the flow, regrouped by kind of work in #386: the sidebar in groups (Work, Automation,
// More, More folded by default) built from the views' own `nav` entries, Home at the top, Settings at
// the end; a group collapses (remembered); Roadmap is a screen of its own (Work › Roadmap); the
// Workflows screen has two entries (Workflows, its Catalog, and Runs). Projects lived inside Settings
// until #354 brought it back to the menu (test/renderer-projects-354.test.js).
// The grouping rule is packages/ui-kit/nav-groups.js (pure, no DOM: window.NavGroups in the page,
// module.exports in Node), required inside each test so this file loads before it exists. The views
// are the real page (test/renderer-app-harness.js loads index.html's scripts in a vm sandbox).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadApp, makeStorage, navEntries, text } = require('../renderer-app-harness');

const NAV_GROUPS = path.join(__dirname, '..', '..', 'nav-groups.js');
const navGroups = () => {
  delete require.cache[require.resolve(NAV_GROUPS)];
  return require(NAV_GROUPS);
};

// the layout as a flat list: a group's id, then its items' labels; an entry outside any group by its label
function tokens(layout) {
  return layout.flatMap((block) => (block.group
    ? [`[${block.group}]`, ...block.items.map((i) => text(i.label))]
    : block.items.map((i) => text(i.label))));
}

// #386: three groups by kind of work, with short titles; More is folded by default
test('NavGroups.GROUPS: work, automation and more, in that order, with their titles; only More is folded by default', () => {
  const { GROUPS } = navGroups();
  assert.deepEqual(GROUPS.map((g) => g.id), ['work', 'automation', 'more']);
  assert.deepEqual(GROUPS.map((g) => g.title), ['Work', 'Automation', 'More']);
  assert.deepEqual(GROUPS.filter((g) => g.collapsed).map((g) => g.id), ['more']);
});

test('navLayout: the groups come in their fixed order whatever the views\' order, each with its title and its items by order; an empty group is left out', () => {
  const { navLayout } = navGroups();
  const layout = navLayout([
    { id: 'usage', label: 'Usage', order: 90, group: 'more' },
    { id: 'backlog', label: 'Backlog', order: 40, group: 'work' },
    { id: 'sessions', label: 'Sessions', order: 50, group: 'more' },
    { id: 'projects', label: 'Projects', order: 38, group: 'work' },
  ]);
  const grouped = layout.filter((b) => b.group);
  assert.deepEqual(grouped.map((b) => b.group), ['work', 'more']);
  assert.deepEqual(grouped.map((b) => b.title), ['Work', 'More']);
  assert.deepEqual(grouped[0].items.map((i) => i.id), ['projects', 'backlog']);
  assert.deepEqual(grouped[1].items.map((i) => i.id), ['sessions', 'usage']);
});

// #386: Work (Runs is the Workflows screen's Runs tab), Automation (Workflows is its Catalog), More;
// Settings stands alone (pinned at the sidebar's bottom by view-registry.js)
// #648: Write & Review and AI Arena left the menu (write-doc's Documents screen, Arena mode in its draft)
test('the menu built from the real views: Home, Work, Automation, More, then Settings', () => {
  const { navLayout } = navGroups();
  const app = loadApp();
  const entries = navEntries(app.defs);
  const expected = [
    'Home',
    '[work]', 'Projects', 'Backlog', 'Roadmap', 'Runs',
    '[automation]', 'Workflows', 'Agents', 'Skills', 'Night watch',
    '[more]', 'Sessions', 'Usage', 'Documents',
    'Settings',
  ];
  // entries the issue does not place (e.g. Analytics) are left out of the comparison
  const got = tokens(navLayout(entries)).filter((t) => expected.includes(t));
  assert.deepEqual(got, expected);
});

test('no menu entry is left for the Dashboard (now Home), the Supervisor (now a drawer) or Artifacts (a tab of Runs)', () => {
  const app = loadApp();
  const labels = navEntries(app.defs).map((e) => text(e.label));
  for (const gone of ['Dashboard', 'Supervisor', 'Artifacts']) {
    assert.ok(!labels.includes(gone), `"${gone}" is still a menu entry: ${labels.join(', ')}`);
  }
  // #648: the Write & Review and AI Arena screens left the menu
  for (const gone of ['Write & Review', 'AI Arena']) {
    assert.ok(!labels.includes(gone), `"${gone}" is still a menu entry: ${labels.join(', ')}`);
  }
  const home = navEntries(app.defs).find((e) => text(e.label) === 'Home');
  assert.equal(home?.id, 'dashboard', 'Home opens the dashboard screen');
  assert.ok(!home.group, 'Home is in no group');
});

// #386: the Workflows screen has two entries (Workflows: the Catalog, Runs), no Builder nor Pipelines
test('the Workflows screen has two menu entries, Workflows (its Catalog tab) under Automation and Runs under Work', () => {
  const app = loadApp();
  const wf = navEntries(app.defs).filter((e) => e.id === 'workflows');
  assert.deepEqual(wf.map((e) => [text(e.label), e.tab, e.group]).sort(), [
    ['Runs', 'runs', 'work'],
    ['Workflows', 'definitions', 'automation'],
  ]);
  const labels = navEntries(app.defs).map((e) => text(e.label));
  for (const gone of ['Definitions', 'Builder', 'Pipelines']) {
    assert.ok(!labels.includes(gone), `"${gone}" is still a menu entry`);
  }
});

test('a group collapses and stays collapsed: the choice is kept in the given storage', () => {
  const storage = makeStorage();
  let ng = navGroups();
  assert.equal(ng.isCollapsed('work', storage), false);
  ng.setCollapsed('work', true, storage);
  assert.equal(ng.isCollapsed('work', storage), true);
  assert.equal(ng.isCollapsed('automation', storage), false);
  assert.ok(storage.length > 0, 'nothing was stored');
  ng = navGroups(); // a new window
  assert.equal(ng.isCollapsed('work', storage), true);
  ng.setCollapsed('work', false, storage);
  assert.equal(ng.isCollapsed('work', storage), false);
});

// #386: More is folded until the user opens it; opened, it stays open in a new window
test('More is folded by default; once opened it stays open, and folds again when folded', () => {
  const storage = makeStorage();
  let ng = navGroups();
  assert.equal(ng.isCollapsed('more', storage), true);
  ng.setCollapsed('more', false, storage);
  assert.equal(ng.isCollapsed('more', storage), false);
  ng = navGroups(); // a new window
  assert.equal(ng.isCollapsed('more', storage), false);
  ng.setCollapsed('more', true, storage);
  assert.equal(ng.isCollapsed('more', storage), true);
});

// #386: three groups
test('the page\'s sidebar shows the three group titles', async () => {
  const app = loadApp();
  await app.boot();
  // what the sidebar holds: its own markup, and what was put into it or into an element of it (`nav…` selectors)
  const seen = new Set();
  const parts = [];
  const walk = (el) => {
    if (!el || typeof el !== 'object' || seen.has(el)) return;
    seen.add(el);
    parts.push(el.innerHTML, el.textContent, ...(el.inserted || []).map(([, html]) => html));
    (el.appended || []).forEach(walk);
  };
  [...app.elements.entries()].filter(([sel]) => /sidebar|(^|[#.\s])nav/.test(sel)).forEach(([, el]) => walk(el));
  const dom = parts.map(text).join(' | ');
  for (const title of ['Work', 'Automation', 'More']) {
    assert.ok(dom.includes(title), `the sidebar has no "${title}" group title`);
  }
});

// a click on a sidebar entry, through the sidebar's delegated listener (app.js)
async function clickNav(app, dataset) {
  const target = app.sandbox.document.createElement('button');
  target.className = 'nav-item';
  Object.assign(target.dataset, dataset);
  const sidebar = app.el('nav.sidebar');
  const ev = { type: 'click', target, currentTarget: sidebar, preventDefault() {}, stopPropagation() {} };
  await sidebar.onclick?.(ev);
  for (const fn of sidebar.listeners.click || []) await fn(ev);
  await app.settle();
}

test('Workflows and Runs in the menu open the Workflows screen on the Catalog and Runs tabs', async () => {
  const app = loadApp();
  await app.boot();
  await clickNav(app, { view: 'workflows', tab: 'definitions' });
  assert.equal(app.state().view, 'workflows');
  assert.equal(app.state().workflowsTab, 'definitions');
  await clickNav(app, { view: 'workflows', tab: 'runs' });
  assert.equal(app.state().view, 'workflows');
  assert.equal(app.state().workflowsTab, 'runs');
});

test('the Backlog keeps its Board and Epics tabs; Roadmap is no longer one of its tabs', () => {
  const app = loadApp();
  const markup = app.defs.get('backlog').markup;
  assert.match(markup, /data-bl-tab="board"/);
  assert.match(markup, /data-bl-tab="epics"/);
  assert.doesNotMatch(markup, /data-bl-tab="roadmap"/);
});

test('Roadmap is a screen of its own, and the links that opened the Backlog\'s Roadmap tab open it', async () => {
  const app = loadApp();
  await app.boot();
  assert.ok(app.defs.has('roadmap'), 'no view registers the id "roadmap"');
  app.run("showView('backlog')");
  await app.settle();
  app.run('window.BacklogActions.showRoadmap()');
  await app.settle();
  assert.equal(app.state().view, 'roadmap');
  app.run("showView('backlog')");
  await app.settle();
  app.run('window.BacklogActions.openStage(1)');
  await app.settle();
  assert.equal(app.state().view, 'roadmap');
});

// a group's element in the sidebar, its title button and its items' box
function navGroup(app, id) {
  const el = app.created.find((e) => e.dataset.group === id && e.classList.contains('nav-group'));
  assert.ok(el, `no "${id}" group in the sidebar`);
  return {
    el,
    title: el.appended.find((n) => n.classList.contains('nav-group-title')),
    items: el.appended.find((n) => n.classList.contains('nav-group-items')),
  };
}

test('a click on a group\'s title folds it (aria-expanded false, its items hidden), remembered; a second click unfolds it', () => {
  const app = loadApp();
  const code = navGroup(app, 'work');
  assert.equal(code.title.getAttribute('aria-expanded'), 'true');
  assert.equal(code.items.classList.contains('hidden'), false);
  code.title.onclick();
  assert.equal(code.title.getAttribute('aria-expanded'), 'false');
  assert.equal(code.items.classList.contains('hidden'), true);
  assert.equal(code.el.classList.contains('collapsed'), true);
  assert.deepEqual(JSON.parse(app.sandbox.localStorage.getItem('craftorio.navCollapsed')), ['work']);
  // the other groups stay open
  assert.equal(navGroup(app, 'automation').items.classList.contains('hidden'), false);
  code.title.onclick();
  assert.equal(code.title.getAttribute('aria-expanded'), 'true');
  assert.equal(code.items.classList.contains('hidden'), false);
});

test('a group folded in a previous window is drawn folded', () => {
  const app = loadApp({ storage: { 'craftorio.navCollapsed': JSON.stringify(['automation']) } });
  const ai = navGroup(app, 'automation');
  assert.equal(ai.title.getAttribute('aria-expanded'), 'false');
  assert.equal(ai.items.classList.contains('hidden'), true);
  assert.equal(navGroup(app, 'work').items.classList.contains('hidden'), false);
});

// #386: a fresh window draws More folded
test('More is drawn folded in a window with nothing stored', () => {
  const app = loadApp();
  const more = navGroup(app, 'more');
  assert.equal(more.title.getAttribute('aria-expanded'), 'false');
  assert.equal(more.items.classList.contains('hidden'), true);
});
