// #503: the script that copies the kit's Lucide icons (ISC) into packages/ui-kit/icons.js. Covers: the chosen
// icons (ICONS, kit name → Lucide name) agree with what icons.js records (sources()), and toKitIcon turns a
// Lucide SVG file into the inner markup icons.js keeps (no <svg> wrapper, no licence comment, no class, the
// same shapes, redrawn on the kit's 16 grid), and the generated block of icons.js records each icon by its
// Lucide file ('<name>.svg') while sources() gives the bare name.
// Seam: scripts/lucide-icons.js { ICONS, toKitIcon } and packages/ui-kit/icons.js { sources }.
// The modules are created by the change: they are loaded inside each test (tests first).
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../scripts/lucide-icons.js');
const loadKit = () => require('../packages/ui-kit/icons.js');

// a lucide-static file as published
const LUCIDE_COPY = [
  '<!-- @license lucide-static v0.460.0 - ISC -->',
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-copy">',
  '  <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />',
  '  <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />',
  '</svg>',
  '',
].join('\n');

const count = (s, re) => (String(s).match(re) || []).length;

test('#503 ICONS names the same Lucide icon for each kit icon as icons.js sources() records', () => {
  const { ICONS } = load();
  const kit = loadKit();
  assert.equal(typeof kit.sources, 'function', 'icons.js exports sources()');
  const recorded = Object.fromEntries(Object.entries(kit.sources()).map(([name, s]) => [name, s.lucide]));
  assert.deepEqual({ ...ICONS }, recorded);
});

test('#503 toKitIcon drops the svg wrapper, the licence comment and the class of a Lucide file', () => {
  const { toKitIcon } = load();
  const out = String(toKitIcon(LUCIDE_COPY));
  assert.deepEqual(
    [out.includes('<svg'), out.includes('</svg>'), out.includes('<!--'), out.includes('class=')],
    [false, false, false, false],
  );
});

test('#503 toKitIcon keeps the Lucide shapes: one rect and one path for lucide-copy', () => {
  const { toKitIcon } = load();
  const out = String(toKitIcon(LUCIDE_COPY));
  assert.deepEqual({ rect: count(out, /<rect\b/g), path: count(out, /<path\b/g) }, { rect: 1, path: 1 });
});

test('#503 toKitIcon redraws a Lucide icon from its 24 grid on the kit 16 grid', () => {
  const { toKitIcon } = load();
  const rect = /<rect\b[^>]*>/.exec(String(toKitIcon(LUCIDE_COPY)))?.[0] || '';
  const attr = (name) => Number((new RegExp(`\\s${name}="([^"]*)"`).exec(rect) || [])[1]);
  // lucide-copy's rect: width 14, x 8, rx 2 on 24 → 9.33, 5.33, 1.33 on 16 (to 0.01)
  const near = (v, want) => Math.abs(v - want) < 0.01;
  assert.deepEqual([near(attr('width'), 9.333), near(attr('x'), 5.333), near(attr('rx'), 1.333)], [true, true, true], rect);
});

// The block of icons.js the script writes: `  name: ['<lucide name>.svg', '<markup>'],` between its
// `lucide:begin` and `lucide:end` lines (the file name, not the bare Lucide name: #351).
function lucideBlock() {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'packages', 'ui-kit', 'icons.js'), 'utf8').split('\n');
  const begin = src.findIndex((l) => l.includes('// lucide:begin'));
  const end = src.findIndex((l) => l.includes('// lucide:end'));
  assert.equal(begin >= 0 && end > begin, true, 'icons.js has a lucide:begin … lucide:end block');
  const entries = {};
  for (const line of src.slice(begin + 1, end)) {
    const m = /^\s*'?([a-z0-9-]+)'?: \['([^']+)', '([^']*)'\],$/.exec(line);
    if (m) entries[m[1]] = { file: m[2], markup: m[3] };
  }
  return entries;
}

test('#503 icons.js records each Lucide icon of ICONS by its file <lucide name>.svg in the generated block', () => {
  const { ICONS } = load();
  const block = lucideBlock();
  const recorded = Object.fromEntries(Object.entries(block).map(([name, e]) => [name, e.file]));
  const expected = Object.fromEntries(Object.entries(ICONS).map(([name, lucide]) => [name, `${lucide}.svg`]));
  assert.deepEqual(recorded, expected);
});

test('#503 sources() gives the bare Lucide name of the recorded file (no .svg) and icon() draws the block markup', () => {
  const kit = loadKit();
  const block = lucideBlock();
  const sources = kit.sources();
  const bad = Object.entries(block)
    .filter(([name, e]) => !sources[name] || `${sources[name].lucide}.svg` !== e.file || sources[name].lucide.endsWith('.svg') || !kit.icon(name).includes(e.markup))
    .map(([name]) => name)
    .sort();
  assert.deepEqual(bad, []);
});
