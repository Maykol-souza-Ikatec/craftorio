// #121 acceptance, written before the code: the City view of a project's Architecture tab in a window
// without WebGL (fronts/analyser/views/project/project-city.js webglProblem) says "WebGL is not available in
// this window, so the city cannot be drawn." in English in the Português (Brasil) interface, while the rest of
// its message (project_city.the_facts_view_has_the_same) is already Portuguese.
// Seam: the view in the mini DOM without WebGL (getContext → null), as project-city-states-373.test.js, with
// the catalog (i18n-sandbox.js) in pt-BR. English is checked as a guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const I18n = require('@craftorio/shared/i18n');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { buildModel } = require('@craftorio/shared/architecture-model');
const { buildCity } = require('@craftorio/shared/city-model');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const hash = '21'.repeat(20);
const FILES = [{ path: 'src/engine/run.js', lines: 100 }, { path: 'src/engine/queue.js', lines: 40 }, { path: 'docs/a.md', lines: 5 }];
const facts = () => buildModel({
  head: { commit: hash, date: '2026-11-28T12:00:00Z' }, branch: 'main', shallow: false, window: { since: null, until: null },
  files: FILES.map((f) => ({ ...f })), log: `\x01${hash} 2026-11-28T12:00:00Z\n\n${FILES.map((f) => `A\t${f.path}`).join('\n')}\n`,
  ignoreRevs: [], attributes: '', exclude: [], includeMass: true, complexity: null,
});
const VIEW_FILES = [
  ...['project-city-modes.js', 'project-city-panels.js'].filter((f) => fs.existsSync(path.join(ROOT, 'fronts', 'analyser', 'views', 'project', f))),
  'project-city-notes.js', 'project-city-cards.js', 'project-city.js',
];

test.afterEach(() => I18n.setLanguage('en'));

function load(answer) {
  const sandbox = {
    console, setTimeout, clearTimeout, Promise,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem: () => {} },
    api: { architectureCity: async () => answer },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    errMsg: (e) => String(e?.message || e),
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  dom.classes.Element.prototype.getContext = () => null; // no WebGL in this window
  withI18n(sandbox);
  vm.createContext(sandbox);
  for (const f of ['globs.js', 'json-schema.js', 'architecture-model.js', 'city-model.js', 'city-layout.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'shared', f), 'utf8'), sandbox);
  }
  for (const f of VIEW_FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, 'fronts', 'analyser', 'views', 'project', f), 'utf8'), sandbox, { filename: f });
  return sandbox;
}

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function cityText(lang) {
  I18n.setLanguage(lang);
  const w = load({ state: 'ok', ...buildCity({ plan: null, facts: facts() }) });
  const city = w.ProjectCity.create({ projectId: 'p1', name: 'fixture-app', onAnalyze: () => {} });
  w.document.body.appendChild(city.el);
  city.update({ facts: { state: 'ok', model: facts() } });
  await settle();
  const shown = text(city.el);
  city.destroy();
  return shown;
}

test('#121 pt-BR: the City view without WebGL does not say "WebGL is not available in this window, so the city cannot be drawn."', async () => {
  const shown = await cityText('pt-BR');
  assert.equal(/WebGL/.test(shown), true, `the view still says WebGL is missing: ${shown.slice(0, 400)}`);
  assert.equal(/is not available in this window|cannot be drawn/.test(shown), false, shown.slice(0, 400));
});

// one city in an already loaded window (the WebGL check is made once per window)
async function shownIn(w) {
  const city = w.ProjectCity.create({ projectId: 'p1', name: 'fixture-app', onAnalyze: () => {} });
  w.document.body.appendChild(city.el);
  city.update({ facts: { state: 'ok', model: facts() } });
  await settle();
  const shown = text(city.el);
  city.destroy();
  return shown;
}

test('#121 pt-BR: when making a WebGL context throws, the City says so in Portuguese with the browser\'s reason', async () => {
  I18n.setLanguage('pt-BR');
  const w = load({ state: 'ok', ...buildCity({ plan: null, facts: facts() }) });
  w.Element.prototype.getContext = () => { throw new Error('GPU-121 blocked'); };
  const shown = await shownIn(w);
  assert.equal(shown.includes('GPU-121 blocked'), true, shown.slice(0, 400));
  assert.equal(/is not available in this window/.test(shown), false, shown.slice(0, 400));
});

test('#121 the WebGL warning follows a language change made after the first check', async () => {
  I18n.setLanguage('pt-BR');
  const w = load({ state: 'ok', ...buildCity({ plan: null, facts: facts() }) });
  const first = await shownIn(w);
  assert.equal(/cannot be drawn/.test(first), false, first.slice(0, 400));
  I18n.setLanguage('en');
  const second = await shownIn(w);
  assert.match(second, /WebGL is not available in this window, so the city cannot be drawn\./);
});

test('#121 guard: in English the City view without WebGL says the city cannot be drawn', async () => {
  assert.match(await cityText('en'), /WebGL is not available in this window, so the city cannot be drawn\./);
});
