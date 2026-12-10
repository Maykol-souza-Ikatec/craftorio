// #503: the script that copies the kit's Lucide icons (ISC) into packages/ui-kit/icons.js. Covers: the chosen
// icons (ICONS, kit name → Lucide name) agree with what icons.js records (sources()), and toKitIcon turns a
// Lucide SVG file into the inner markup icons.js keeps (no <svg> wrapper, no licence comment, no class, the
// same shapes; the coordinates may be rescaled to the kit's 16 grid, so they are not compared).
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
