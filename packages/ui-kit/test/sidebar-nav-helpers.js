// A test helper (not a test): the real page booted with a workspace's settings, and readers of its
// sidebar: which nav buttons a view has, whether they are shown, whether one carries the LAB badge
// (`.nav-badge.nav-lab`). Built on renderer-app-harness.js, whose querySelectorAll answers []: page()
// gives the page one that finds its created elements. Used by the tests of #215 (lab screens behind
// Developer mode) and #351 (Documents is a regular screen).
const { loadApp } = require('./renderer-app-harness');

const clone = (x) => JSON.parse(JSON.stringify(x));
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

// finds the page's created elements by the last compound of a selector (#id, .class, tag, [data-x],
// [data-x="v"]; pseudo-classes ignored)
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

// The page on a workspace with these settings (setSettings merges like the engine), its
// querySelectorAll able to find the sidebar's buttons, booted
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
// a LAB badge inside the button: in its markup or as an appended element
function hasLabBadge(el) {
  const html = String(el.innerHTML || '');
  if (/class="[^"]*\bnav-badge\b[^"]*\bnav-lab\b|class="[^"]*\bnav-lab\b[^"]*\bnav-badge\b/.test(html)) return true;
  if (el.classList?.contains('nav-badge') && el.classList.contains('nav-lab')) return true;
  return (el.appended || []).some((c) => c && typeof c === 'object' && hasLabBadge(c));
}
// a shown button among these has the LAB badge
const labBadged = (els) => els.filter(shown).some(hasLabBadge);

module.exports = { clone, hasLabBadge, labBadged, navButtons, page, shown, shownCount, simpleMatch };
