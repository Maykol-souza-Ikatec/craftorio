// #518: the Releases screen's header (.page-head.rl-head, releases.js headHtml: the title and subtitle, the flow
// chip, "Switch to release candidates", the Stable chip and "Project map") is one flex row that never wraps, so
// at 1366x768 the two buttons broke their labels on two lines and at 1024x768 the row ran past the view
// (790 px in 750 px). The header must keep each button on one line and stay inside the view.
// The screen is drawn by the renderer harness (packages/ui-kit/test/renderer-app-harness.js) with the
// releases:overview stub; its header is then cascaded with the page's stylesheets by
// @craftorio/ui-kit/test/css-layout.js (no browser; 7 px per character).
// The flex row, as a browser lays it out: each item starts at its one-line width (flex-basis auto: the
// subtitle on one line, a button's label on one line); when their sum and the gaps pass the row, every item
// shrinks (a button's label then breaks on two lines) down to its narrowest (min-content), past which the row
// overflows. A row that wraps (flex-wrap) moves items to a new line instead.
// Width: the window minus the sidebar (200) and .view's side paddings (64): 1366 → 1102, 1024 → 760.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { parseHtml, styleSheet, layoutOf, elements, textOf, describe, CH } = require('@craftorio/ui-kit/test/css-layout.js');
const { overviewOf } = require('../releases-overview-stub');

const SHEETS = ['style.css', 'views/releases/releases.css'];
const LIST = {
  releases: [{ version: 'v1.6.0', tag: 'v1.6.0', date: '2026-11-20T10:00:00.000Z', issues: [], runs: 1, cost: 1, status: 'shipped' }],
  next: { issues: [{ number: 15, title: 'Refund a failed payment' }], commits: 2, runs: 1, notes: '' },
  stable: { version: 'v1.7.0', bump: 'minor' },
  run: null,
  candidates: [],
};
const view = (win) => win - 200 - 64;
// the header row's column gap (css-layout.js does not cascade gap): the last .rl-head rule naming one
function gap() {
  const css = fs.readFileSync(require('../../../../scripts/source-tree').pageFile(path.join(__dirname, '..', '..', '..', '..'), 'views/releases/releases.css'), 'utf8');
  const gaps = [...css.matchAll(/\.rl-head\s*\{[^}]*?\bgap:\s*(?:\d+px\s+)?(\d+)px/g)].map((m) => Number(m[1]));
  return gaps.length ? gaps.at(-1) : 0;
}
const px = (v) =>{ const m = /^(-?\d+(?:\.\d+)?)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : 0; };

async function head(lang) {
  const api = { listReleases: async () => LIST, releasesOverview: async () => ({ ...overviewOf(LIST), flow: 'milestone' }) };
  const app = loadApp({ api });
  await app.boot();
  app.run(`I18n.setLanguage('${lang}')`);
  app.sandbox.CurrentProject.get = () => 'p1';
  app.run("showView('releases')");
  await app.settle(20);
  const el = elements(parseHtml(String(app.el('#rel-body').innerHTML || ''))).find((e) => e.classes.has('rl-head'));
  assert.ok(el, 'the Releases header is drawn');
  assert.equal(elements(el).some((e) => e.attrs['data-testid'] === 'release-flow-switch'), true, 'the flow switch button is in the header');
  return el;
}

// the header's flex row: its items, its gaps, each item's one-line and narrowest widths
function row(el) {
  const L = layoutOf(styleSheet(SHEETS));
  const s = L.computed(el);
  const items = el.children.filter((c) => c.tag && L.computed(c).display !== 'none');
  const box = (c) => px(L.computed(c).padL) + px(L.computed(c).padR) + (c.tag === 'button' || c.classes.has('rl-chip') ? 2 : 0);
  // one line: an inline item's text; a block's widest child (the h1 row, the subtitle) on one line
  const oneLine = (c) => {
    const blocks = c.children.filter((k) => k.tag);
    const lines = L.computed(c).display === 'block' && blocks.length ? blocks.map((k) => textOf(k).trim()) : [textOf(c).trim()];
    return Math.max(...lines.map((l) => l.length * CH)) + box(c);
  };
  return {
    items,
    wraps: /wrap/.test(s.flexWrap || '') && s.flexWrap !== 'nowrap',
    gaps: gap() * Math.max(0, items.length - 1),
    oneLine: items.reduce((sum, c) => sum + oneLine(c), 0),
    narrowest: items.reduce((sum, c) => sum + L.minContent(c), 0),
  };
}

for (const lang of ['en', 'pt-BR']) {
  test(`#518 the Releases header stays inside the view at 1024px (${lang})`, async () => {
    const r = row(await head(lang));
    const need = r.narrowest + r.gaps;
    assert.ok(r.wraps || need <= view(1024), `the header's items need at least ${need}px (${r.narrowest} + ${r.gaps} of gaps) in a ${view(1024)}px view and the row never wraps`);
  });

  test(`#518 the Releases header's buttons keep their label on one line at 1366px (${lang})`, async () => {
    const el = await head(lang);
    const r = row(el);
    const need = r.oneLine + r.gaps;
    const buttons = r.items.filter((c) => c.tag === 'button').map(describe).join(', ');
    assert.ok(r.wraps || need <= view(1366), `the header's items need ${need}px on one line (${r.oneLine} + ${r.gaps} of gaps) in a ${view(1366)}px view and the row never wraps, so they shrink and the buttons break their labels: ${buttons}`);
  });
}
