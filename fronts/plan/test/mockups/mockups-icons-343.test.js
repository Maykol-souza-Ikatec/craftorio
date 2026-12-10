// #343 one line-icon set (16px, 1.5px stroke) in the UI kit, so the Mockups screen and the other screens draw
// the same icons. Written before the code. The contract:
// - a dual-load module (Node: module.exports, browser: window.Icons) at packages/ui-kit/icons.js (or
//   fronts/shared/icons.js) with names() → [name] and icon(name) → '<svg …>' markup: viewBox="0 0 16 16",
//   width/height 16, fill="none", stroke="currentColor", stroke-width="1.5", aria-hidden="true";
// - the page loads it (window.Icons) and every icon the Mockups editor's toolbar and bottom bar draw is one of
//   the set (the same viewBox and stroke).
// The module is required inside each test (it does not exist before the change). Values are compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CANDIDATES = ['packages/ui-kit/icons.js', 'fronts/shared/icons.js'].map((p) => path.join(ROOT, ...p.split('/')));

function icons() {
  const file = CANDIDATES.find((f) => fs.existsSync(f));
  assert.ok(file, `the icon set exists at ${CANDIDATES.map((f) => path.relative(ROOT, f)).join(' or ')}`);
  return require(file);
}
const attr = (svg, k) => (new RegExp(`\\s${k}="([^"]*)"`).exec(svg) || [])[1] ?? null;

test('#343 the icon set lists its icons and draws each by name', () => {
  const set = icons();
  const names = typeof set.names === 'function' ? [...set.names()].map(String) : [];
  const drawn = names.filter((n) => /^<svg\b[\s\S]*<\/svg>$/.test(String(set.icon(n)).trim()));
  assert.deepEqual([names.length >= 12, drawn.length], [true, names.length]);
});

test('#343 every icon is a 16px line icon with a 1.5px stroke in the current colour, hidden from screen readers', () => {
  const set = icons();
  const bad = [...set.names()].map(String).filter((n) => {
    const svg = String(set.icon(n));
    return [attr(svg, 'viewBox'), attr(svg, 'width'), attr(svg, 'height'), attr(svg, 'fill'), attr(svg, 'stroke'), attr(svg, 'stroke-width'), attr(svg, 'aria-hidden')].join('|')
      !== '0 0 16 16|16|16|none|currentColor|1.5|true';
  });
  assert.deepEqual(bad, []);
});

async function mockupEditor() {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: 'pt-BR' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: 'pt-BR' } }),
      listMockupVersions: async () => [{ commit: 'c41e2a9aaaaaaaa', message: 'v1' }],
      readMockupChat: async () => [],
      listMockups: async () => [{ slug: 'orders-dashboard', title: 'Orders dashboard' }],
    },
  });
  app.sandbox.location.search = '?window=mockup&project=p1&slug=orders-dashboard';
  await app.boot();
  await app.settle(10);
  return app;
}

test('#343 the page loads the icon set (window.Icons)', async () => {
  icons();
  const app = await mockupEditor();
  assert.deepEqual([app.run('typeof window.Icons'), app.run('typeof (window.Icons && window.Icons.icon)')], ['object', 'function']);
});

test('#343 the Mockups toolbar and bottom bar draw their icons from the one set', async () => {
  icons();
  const app = await mockupEditor();
  const html = [...app.elements.values(), ...app.created].map((e) => String(e.innerHTML || '')).join('\n');
  const regions = ['mockups-toolbar', 'mockups-bottom-bar'].map((id) => {
    const at = html.indexOf(`data-testid="${id}"`);
    return at < 0 ? '' : html.slice(at, at + 20000);
  }).join('\n') + ['#mockups-toolbar', '#mockups-bottom-bar'].map((s) => String(app.elements.get(s)?.innerHTML || '')).join('\n');
  const svgs = [...regions.matchAll(/<svg\b[^>]*>/g)].map((m) => m[0]);
  const odd = svgs.filter((s) => `${attr(s, 'viewBox')}|${attr(s, 'stroke-width')}` !== '0 0 16 16|1.5');
  assert.deepEqual([svgs.length > 0, odd], [true, []]);
});
