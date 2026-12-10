// #415 Home offers Start workflow and its flow stages read as links. Home's Overview carries a primary
// "Start workflow" button (data-testid="home-start-workflow", class "btn primary") next to its title, with or
// without projects, that opens the Start drawer (openDrawer); each stage of the flow strip is a link card
// (data-testid="home-stage-card", data-stage kept) with its count, its label and where it goes ("Open Backlog"),
// focusable, opening the same place as a stage's click did. The empty state's three actions stay.
// Through the page (test/renderer-app-harness.js): a fake window.api, the markup Home writes, its clicks.
// (en.json and pt-BR.json holding the same keys in the same order is shared/test/i18n-catalog-lines-35.test.js's.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, text } = require('../renderer-app-harness');

const PROJECTS = [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/work/one' }];
const issue = (number, column) => ({ number, title: `Issue ${number}`, state: 'open', column, labels: [], isEpic: false });
const run = (runId) => ({ runId, workflow: 'software-development', file: 'software-development.yaml', projectId: 'p1', issues: [], startedAt: new Date().toISOString(), status: 'running', waiting: 0, inputs: {}, gates: [], passedGates: [] });

// a project with two issues to do and one run in progress (Developer mode on: every stage's screen is shown)
const PROJECT_API = {
  listProjects: async () => PROJECTS,
  getSettings: async () => ({ lastProject: 'p1', developerMode: true }),
  listWorkflows: async () => [{ file: 'software-development.yaml', name: 'software-development', category: 'build' }],
  getBacklog: async () => ({ issues: [issue(11, 'todo'), issue(12, 'todo')], epics: [], roadmap: { stages: [] } }),
  listActiveRuns: async () => [run('r1')],
};
// a new workspace: no project, no run
const EMPTY_API = {
  listProjects: async () => [],
  getSettings: async () => ({ developerMode: true }),
  listWorkflows: async () => [],
  listActiveRuns: async () => [],
  listUnpushed: async () => [],
  listDiscoveryCards: async () => [],
  getBacklog: async () => null,
  listReleases: async () => null,
  nightWatchMorning: async () => null,
};

async function home(api, storage) {
  const app = loadApp({ storage, api });
  await app.boot();
  app.run("showView('dashboard')");
  await app.settle(30);
  // the Start drawer, observed: how many times it was opened
  app.run('globalThis.__drawerOpened = 0; openDrawer = async () => { globalThis.__drawerOpened += 1; };');
  return app;
}
const withProject = () => home(PROJECT_API, { 'craftorio.currentProject': 'p1' });
const freshWorkspace = () => home(EMPTY_API, {});
const drawerOpened = (app) => app.run('globalThis.__drawerOpened');

// everything the page drew: every element's markup and the views' own markup (the button may sit in Home's head)
function pageMarkup(app) {
  const parts = [];
  for (const el of [...app.elements.values(), ...app.created]) {
    parts.push(String(el.innerHTML || ''));
    for (const [, html] of el.inserted || []) parts.push(String(html || ''));
  }
  for (const def of app.defs.values()) parts.push(String(def.markup || ''));
  return parts.join('\n');
}
const homeBody = (app) => String(app.el('#home-body').innerHTML || '');

// the opening tags carrying data-testid="<testid>", each with its markup up to the next one (or `max` chars)
function blocks(html, testid, max = 1500) {
  const tags = [...html.matchAll(new RegExp(`<[a-z][^>]*\\bdata-testid="${testid}"[^>]*>`, 'gi'))];
  return tags.map((m, i) => {
    const end = i + 1 < tags.length ? Math.min(tags[i + 1].index, m.index + max) : m.index + max;
    return { tag: m[0], html: html.slice(m.index, end) };
  });
}
// a tag's attributes: { name: value }
const attrsOf = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
// the dataset / attrs the harness puts on the element it clicks, from the tag the view drew
function targetOf(tag) {
  const dataset = {};
  const attrs = {};
  for (const [k, v] of Object.entries(attrsOf(tag))) {
    if (k.startsWith('data-')) dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    attrs[k] = v;
  }
  return { dataset, attrs };
}
const tagName = (tag) => (/^<([a-z]+)/i.exec(tag) || [])[1].toLowerCase();
const nativeLink = (tag) => tagName(tag) === 'button' || (tagName(tag) === 'a' && /\shref="/.test(tag));
const focusable = (tag) => nativeLink(tag) || /\stabindex="0"/.test(tag);
// the text of the element the tag opens (up to its closing tag)
function ownText(b) {
  const name = tagName(b.tag);
  const close = b.html.indexOf(`</${name}>`);
  return text(close < 0 ? b.html : b.html.slice(0, close));
}

// Activates a stage card: a click on a native button / link, else Enter on it (the card, Home's section, the document).
async function activate(app, sel, tag) {
  const { dataset, attrs } = targetOf(tag);
  if (nativeLink(tag)) return app.click(sel, { dataset, attrs, within: ['#view-dashboard'] });
  const target = app.el(sel);
  Object.assign(target.dataset, dataset);
  Object.assign(target.attrs, attrs);
  const ev = {
    type: 'keydown', key: 'Enter', code: 'Enter', target, currentTarget: target, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; },
  };
  for (const node of [target, app.el('#view-dashboard')]) {
    if (ev.stopped) break;
    ev.currentTarget = node;
    for (const fn of node.listeners.keydown || []) await fn(ev);
  }
  if (!ev.stopped) app.sandbox.document.dispatchEvent(ev);
  await app.settle(10);
  return target;
}

// the stage cards of the strip: { stage, tag, text }
const stageCards = (app) => blocks(homeBody(app), 'home-stage-card', 600).map((b) => ({ stage: attrsOf(b.tag)['data-stage'], tag: b.tag, text: text(b.html) }));

// ---- Start workflow -----------------------------------------------------------------------------

test('with a project, Home\'s overview shows a primary "Start workflow" button that opens the Start drawer (#415)', async () => {
  const app = await withProject();
  const button = blocks(pageMarkup(app), 'home-start-workflow')[0];
  assert.ok(button, 'a data-testid="home-start-workflow" element on Home');
  assert.equal(tagName(button.tag), 'button', 'it is a <button>');
  const cls = (attrsOf(button.tag).class || '').split(/\s+/);
  assert.equal(cls.includes('btn') && cls.includes('primary'), true, `class "btn primary" (got "${attrsOf(button.tag).class}")`);
  assert.equal(ownText(button), 'Start workflow');
  await app.click('[data-testid="home-start-workflow"]', { ...targetOf(button.tag), within: ['#view-dashboard'] });
  assert.equal(drawerOpened(app), 1, 'openDrawer called once');
});

test('in a new workspace (no project) the "Start workflow" button is there too and opens the drawer; the empty state keeps its three actions (#415)', async () => {
  const app = await freshWorkspace();
  const markup = pageMarkup(app);
  for (const testid of ['home-empty-create-project', 'home-empty-capture-idea', 'home-empty-run-workflow']) {
    assert.equal(blocks(homeBody(app), testid).length, 1, `the empty state's ${testid} stays`);
  }
  const button = blocks(markup, 'home-start-workflow')[0];
  assert.ok(button, 'a data-testid="home-start-workflow" element without projects');
  assert.equal(ownText(button), 'Start workflow');
  await app.click('[data-testid="home-start-workflow"]', { ...targetOf(button.tag), within: ['#view-dashboard'] });
  assert.equal(drawerOpened(app), 1, 'openDrawer called once');
});

// ---- the stages as link cards -------------------------------------------------------------------

// where each stage goes (the screen its click opens)
const SCREEN = { inbox: /Open Inbox/, discovery: /Open Discovery/, ready: /Open Discovery/, todo: /Open Backlog/, running: /Open (Workflows|Runs)/, merged: /Open Backlog/, released: /Open Releases/ };

test('each flow stage is a focusable link card with its count, its label and where it goes (#415)', async () => {
  const app = await withProject();
  const cards = stageCards(app);
  assert.deepEqual(cards.map((c) => c.stage), ['inbox', 'discovery', 'ready', 'todo', 'running', 'merged', 'released'], 'one data-testid="home-stage-card" per stage, data-stage kept');
  for (const c of cards) {
    assert.equal(focusable(c.tag), true, `${c.stage}: a <button>, an <a href> or tabindex="0" (got ${c.tag})`);
    assert.match(c.text, SCREEN[c.stage], `${c.stage}: its destination ("${c.text}")`);
  }
  const todo = cards.find((c) => c.stage === 'todo');
  assert.match(todo.text, /\b2\b/, 'To do counts the two issues');
  assert.match(todo.text, /To do/i, 'its label');
  const running = cards.find((c) => c.stage === 'running');
  assert.match(running.text, /\b1\b/, 'Running counts the run in progress');
  assert.match(running.text, /Running/, 'its label');
});

test('activating the Running card opens Workflows on the Runs tab, filtered on the project\'s runs in progress (#415)', async () => {
  const app = await withProject();
  const card = stageCards(app).find((c) => c.stage === 'running');
  assert.ok(card, 'a home-stage-card for Running');
  await activate(app, '[data-testid="home-stage-card"]', card.tag);
  const s = app.state();
  assert.equal(s.view, 'workflows');
  assert.equal(s.workflowsTab, 'runs');
  const q = app.run('window.RunsBoard.query()');
  assert.equal(q.status, 'running');
  assert.equal(q.q, 'Project One');
});

test('activating the Released card opens the Releases screen (#415)', async () => {
  const app = await withProject();
  const card = stageCards(app).find((c) => c.stage === 'released');
  assert.ok(card, 'a home-stage-card for Released');
  await activate(app, '[data-testid="home-stage-card"]', card.tag);
  assert.equal(app.state().view, 'releases');
});

// ---- the catalogs -------------------------------------------------------------------------------

test('the "Start workflow" label is a dashboard key of en.json, translated in pt-BR.json (#415)', () => {
  const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'shared', 'i18n', `${lang}.json`), 'utf8'));
  const en = catalog('en');
  const pt = catalog('pt-BR');
  const keys = Object.keys(en).filter((k) => k.startsWith('dashboard.') && en[k] === 'Start workflow');
  assert.equal(keys.length >= 1, true, 'a dashboard.* key whose English is "Start workflow"');
  for (const k of keys) {
    assert.equal(typeof pt[k], 'string', `${k} in pt-BR.json`);
    assert.equal(pt[k].trim().length > 0 && pt[k] !== 'Start workflow', true, `${k} translated in pt-BR.json (got "${pt[k]}")`);
  }
});
