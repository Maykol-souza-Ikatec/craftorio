// #351 Documents is a regular screen: on a fresh install (no settings, Developer mode off) the sidebar
// lists Documents under Plan & Design, without a LAB badge; Inbox, Discovery and Errors stay lab screens
// (#215), shown with the LAB badge only in Developer mode. The page is the real one
// (test/renderer-app-harness.js loads index.html's scripts in a vm sandbox), booted as in lab-nav-215.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, navEntries } = require('./renderer-app-harness');

const STILL_LAB = ['inbox', 'discovery', 'errors'];
const clone = (x) => JSON.parse(JSON.stringify(x));
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

// the harness's querySelectorAll answers []: this one finds the page's created elements by the last
// compound of a selector (#id, .class, tag, [data-x], [data-x="v"]; pseudo-classes ignored)
function simpleMatch(el, sel) {
  return String(sel).split(',').some((part) => {
    const last = part.trim().split(/\s+|>/).filter(Boolean).pop() || '';
    const compound = last.replace(/:[\w-]+(\([^)]*\))?/g, '');
    if (!compound) return false;
    const m = /^([a-zA-Z][\w-]*|\*)?(.*)$/.exec(compound);
    if (m[1] && m[1] !== '*' && el.tagName !== m[1].toUpperCase()) return false;
    for (const t of m[2].matchAll(/([#.])([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)) {
      if (t[1] === '#') { if (el.id !== t[2]) return false; continue; }
      if (t[1] === '.') { if (!el.classList.contains(t[2])) return false; continue; }
      const name = t[3];
      const dataKey = name.startsWith('data-') ? camel(name.slice(5)) : null;
      const v = dataKey && dataKey in el.dataset ? el.dataset[dataKey] : el.attrs[name];
      if (v === undefined) return false;
      if (t[4] !== undefined && String(v) !== t[4]) return false;
    }
    return true;
  });
}

async function page({ settings = {}, appInfo = {} } = {}) {
  let saved = { setupDone: true, ...clone(settings) };
  const app = loadApp({
    api: {
      appInfo: async () => ({ simulationOnly: false, ...appInfo }),
      getSettings: async () => clone(saved),
      setSettings: async (patch) => { saved = { ...saved, ...clone(patch || {}) }; return clone(saved); },
    },
  });
  const qsa = (sel) => app.created.filter((el) => el.isConnected !== false && simpleMatch(el, sel));
  app.sandbox.document.querySelectorAll = qsa;
  for (const el of [...app.created, ...app.elements.values()]) el.querySelectorAll = qsa;
  await app.boot();
  return app;
}

const shown = (el) => !el.classList.contains('hidden') && el.hidden !== true && !('hidden' in el.attrs)
  && el.isConnected !== false && el.style.display !== 'none';
const navButtons = (app, view) => app.created.filter((el) => el.classList.contains('nav-item') && el.dataset.view === view);
const shownCount = (els) => els.filter(shown).length;
function hasLabBadge(el) {
  const html = String(el.innerHTML || '');
  if (/class="[^"]*\bnav-badge\b[^"]*\bnav-lab\b|class="[^"]*\bnav-lab\b[^"]*\bnav-badge\b/.test(html)) return true;
  if (el.classList?.contains('nav-badge') && el.classList.contains('nav-lab')) return true;
  return (el.appended || []).some((c) => c && typeof c === 'object' && hasLabBadge(c));
}

test('#351 Documents registers a regular Plan & Design nav entry (no lab flag)', () => {
  const docs = navEntries(loadApp().defs).filter((e) => e.id === 'docs');
  assert.ok(docs.length > 0, 'Documents has a nav entry');
  for (const e of docs) {
    assert.equal(e.group, 'plan', 'under Plan & Design');
    assert.notEqual(e.lab, true, 'Documents is not a lab screen');
  }
});

test('#351 a fresh workspace (Developer mode off) lists Documents in the sidebar, without the LAB badge', async () => {
  const app = await page({ settings: {} });
  const docs = navButtons(app, 'docs');
  assert.ok(shownCount(docs) > 0, 'Documents is shown');
  assert.equal(docs.filter(shown).some(hasLabBadge), false, 'Documents has no LAB badge');
  for (const id of STILL_LAB) assert.equal(shownCount(navButtons(app, id)), 0, `${id} stays hidden`);
});

test('#351 a deep link to Documents lands on it with Developer mode off', async () => {
  const app = await page({ settings: { developerMode: false }, appInfo: { startView: 'docs' } });
  assert.equal(app.state().view, 'docs');
});

test('#351 Developer mode still adds the other lab screens with the LAB badge; Documents stays unbadged', async () => {
  const app = await page({ settings: { developerMode: true } });
  for (const id of STILL_LAB) {
    assert.ok(shownCount(navButtons(app, id)) > 0, `${id} is shown`);
    assert.equal(navButtons(app, id).filter(shown).some(hasLabBadge), true, `${id} has the LAB badge`);
  }
  const docs = navButtons(app, 'docs');
  assert.ok(shownCount(docs) > 0, 'Documents is shown');
  assert.equal(docs.filter(shown).some(hasLabBadge), false, 'Documents has no LAB badge');
});
