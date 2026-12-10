// #503: the UI kit's icon set (packages/ui-kit/icons.js) is every screen's icon set, its icons copied from
// Lucide (ISC) by scripts/lucide-icons.js, only the icons in use, each with its Lucide name and licence
// recorded; the kit's own icons with no Lucide equivalent stay (their names: fronts/plan/test/mockups/
// mockups-icons-343.test.js). Covers: sources() (which icons come from Lucide), the five shared actions
// (delete, copy, open, refresh, settings), each Lucide icon's form (16 px, 1.5 px effective stroke, current
// colour, hidden from screen readers, no emoji), the licence notice and "only icons in use".
// Seam: packages/ui-kit/icons.js { names, icon, sources }.
// The module's new export is created by the change: icons.js is loaded inside each test (tests first).
// Values are compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const ICONS_FILE = path.join(ROOT, 'packages', 'ui-kit', 'icons.js');
const load = () => require('../../icons.js');

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ACTIONS = ['copy', 'open', 'refresh', 'settings', 'trash'];

// icons.js sources() as a plain object; fails naming the missing export.
function sourcesOf(set) {
  assert.equal(typeof set.sources, 'function', 'icons.js exports sources()');
  return set.sources() || {};
}

// An attribute of the root <svg …> tag, or null.
function rootAttr(svg, name) {
  const open = (/^<svg\b[^>]*>/.exec(svg) || [''])[0];
  return (new RegExp(`\\s${name}="([^"]*)"`).exec(open) || [])[1] ?? null;
}

// The files a screen draws from, icons.js aside: fronts/*/views/**/*.js, the kit's top-level *.js and
// packages/ui-kit/views/**/*.js, packages/shared/*.js, and the shells' apps/*/renderer/index.html (their
// data-icon="<name>" slots). A name is in use when one of them quotes it, so no list of names kept only to
// satisfy this test is needed.
function screenFiles() {
  const out = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.js')) out.push(p);
    }
  };
  const topJs = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.js') && e.name !== 'icons.js') out.push(path.join(dir, e.name));
    }
  };
  for (const parent of ['fronts', 'apps']) {
    for (const e of fs.readdirSync(path.join(ROOT, parent), { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      if (parent === 'fronts') walk(path.join(ROOT, parent, e.name, 'views'));
      const html = path.join(ROOT, parent, e.name, 'renderer', 'index.html');
      if (parent === 'apps' && fs.existsSync(html)) out.push(html);
    }
  }
  topJs(path.join(ROOT, 'packages', 'ui-kit'));
  walk(path.join(ROOT, 'packages', 'ui-kit', 'views'));
  topJs(path.join(ROOT, 'packages', 'shared'));
  return out;
}

test('#503 sources() lists at least one icon copied from Lucide', () => {
  const sources = sourcesOf(load());
  assert.equal(Object.keys(sources).length > 0, true);
});

test('#503 every icon in sources() is one of names()', () => {
  const set = load();
  const names = new Set(set.names());
  const unknown = Object.keys(sourcesOf(set)).filter((n) => !names.has(n)).sort();
  assert.deepEqual(unknown, []);
});

test('#503 every sources() entry records an ISC licence and a kebab-case Lucide name', () => {
  const sources = sourcesOf(load());
  const bad = Object.entries(sources)
    .filter(([, s]) => !s || s.license !== 'ISC' || typeof s.lucide !== 'string' || !KEBAB.test(s.lucide))
    .map(([n, s]) => `${n}: ${JSON.stringify(s)}`)
    .sort();
  assert.deepEqual(bad, []);
});

test('#503 the shared actions (trash, copy, open, refresh, settings) are icons copied from Lucide', () => {
  const set = load();
  const names = new Set(set.names());
  const sources = sourcesOf(set);
  const missing = ACTIONS.filter((n) => !names.has(n) || !sources[n]);
  assert.deepEqual(missing, []);
});

test('#503 every Lucide icon is a 16 px line icon in the current colour with a 1.5 px effective stroke and no emoji', () => {
  const set = load();
  const bad = [];
  for (const name of Object.keys(sourcesOf(set)).sort()) {
    const svg = String(set.icon(name));
    const viewBox = String(rootAttr(svg, 'viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const strokeWidth = Number(rootAttr(svg, 'stroke-width'));
    const effective = (strokeWidth * 16) / viewBox[2];
    const form = [
      svg.startsWith('<svg'),
      rootAttr(svg, 'width'), rootAttr(svg, 'height'), rootAttr(svg, 'fill'), rootAttr(svg, 'stroke'), rootAttr(svg, 'aria-hidden'),
      Math.abs(effective - 1.5) < 1e-9,
      /\p{Extended_Pictographic}/u.test(svg),
    ].join('|');
    if (form !== 'true|16|16|none|currentColor|true|true|false') bad.push(`${name}: ${form}`);
  }
  assert.deepEqual(bad, []);
});

test('#503 icons.js keeps the Lucide ISC licence notice', () => {
  load();
  const src = fs.readFileSync(ICONS_FILE, 'utf8');
  assert.deepEqual([src.includes('Lucide'), src.includes('ISC')], [true, true]);
});

test('#503 only icons in use are copied from Lucide: each is named in a screen or kit file', () => {
  const lucide = Object.keys(sourcesOf(load()));
  assert.equal(lucide.length > 0, true, 'sources() lists the Lucide icons');
  const text = screenFiles().map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const unused = lucide.filter((n) => !text.includes(`'${n}'`) && !text.includes(`"${n}"`)).sort();
  assert.deepEqual(unused, []);
});
