// #214: the sidebar's Night watch item showed its badge broken while the watch was on: "☾" above "6"
// in a tall narrow box, and the pt-BR label "Vigília noturna" wrapping to two lines next to it. The
// badge (.nav-badge.nw-moon, views/nightwatch/nightwatch.css, on the shared .nav-badge of style.css)
// must keep its text on one line and not shrink in the flex .nav-item; the item's label stays on one
// line, cut with "…" when it cannot fit (the full text is in the item's title tooltip). Every other
// .nav-badge (the Backlog's count, the Oracle's unread, a preview's "lab") must not wrap either.
// No browser: test/css-layout.js cascades the page's stylesheets onto the markup the menu builds
// (view-registry.js: `<button class="nav-item" data-view title>${icon}<span>${label}</span></button>`,
// the screen's mount() appends its badge).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { parseHtml, styleSheet, layoutOf, elements, textOf } = require('../css-layout.js');

const SHEETS = ['style.css', 'views/nightwatch/nightwatch.css', 'views/oracle/oracle.css', 'views/backlog/backlog.css'];
const I18N = path.join(__dirname, '..', '..', '..', 'shared', 'i18n');
const LABELS = { en: 'Night watch', 'pt-BR': 'Vigília noturna' };
const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true" width="17"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>';
const SIDEBAR_WIDTHS = [200, 150]; // the sidebar's width (style.css .sidebar) and a narrower one

// the sidebar as the menu builds it, the Night watch item with its badge on ("☾ 6") in the Monitor group
function sidebar(lang, width) {
  const item = `<button class="nav-item" data-view="nightwatch" data-order="105">${MOON}<span>${LABELS[lang]}</span><span id="nav-nightwatch-badge" class="nav-badge nw-moon">☾ 6</span></button>`;
  const backlog = `<button class="nav-item" data-view="backlog" data-order="20">${MOON}<span>Backlog</span><span id="nav-backlog-unpushed" class="nav-badge warn">12</span></button>`;
  const lab = `<button class="nav-item" data-view="arena" data-order="60">${MOON}<span>Arena</span><span class="nav-badge nav-lab" aria-hidden="true"></span></button>`;
  const oracle = `<button id="nav-oracle" type="button" class="btn ghost btn-icon nav-oracle"><span>Oracle</span><span id="nav-oracle-count" class="nav-badge oracle-unread">3</span></button>`;
  return parseHtml(`<header class="app-header">${oracle}</header><div class="shell"><nav class="sidebar" style="width: ${width}px"><div class="sidebar-menu">${backlog}${lab}<div class="nav-group"><div class="nav-group-items">${item}</div></div></div></nav></div>`);
}

const byId = (doc, id) => elements(doc).find((e) => e.attrs.id === id);
const nightItem = (doc) => elements(doc).find((e) => e.attrs['data-view'] === 'nightwatch');
const labelOf = (item) => item.children.find((c) => c.tag === 'span' && !c.classes.has('nav-badge'));

for (const lang of Object.keys(LABELS)) {
  for (const width of SIDEBAR_WIDTHS) {
    test(`#214 the night watch badge reads "☾ 6" on one line and does not shrink (${lang}, sidebar ${width}px)`, () => {
      const doc = sidebar(lang, width);
      const L = layoutOf(styleSheet(SHEETS));
      const badge = byId(doc, 'nav-nightwatch-badge');
      assert.equal(textOf(badge), '☾ 6');
      assert.equal(L.computed(badge).wrap, 'nowrap', '.nav-badge.nw-moon breaks "☾ 6" at its space: no white-space: nowrap');
      assert.equal(L.computed(badge).flexShrink, 0, '.nav-badge.nw-moon shrinks in the flex .nav-item: no flex: none');
      // the badge's whole text fits: nothing else in the row forces it narrower than "☾ 6"
      assert.ok(L.minContent(badge) >= 3 * 7, `the badge is narrower than its text (${L.minContent(badge)}px)`);
    });

    test(`#214 the Night watch label stays on one line, cut with "…" when it cannot fit (${lang}, sidebar ${width}px)`, () => {
      const doc = sidebar(lang, width);
      const L = layoutOf(styleSheet(SHEETS));
      const label = labelOf(nightItem(doc));
      assert.equal(textOf(label), LABELS[lang]);
      assert.equal(L.computed(label).wrap, 'nowrap', `"${LABELS[lang]}" wraps to two lines: the item's label has no white-space: nowrap`);
      assert.equal(L.truncates(label), true, 'the label does not end in "…" (overflow hidden + text-overflow: ellipsis + nowrap)');
      assert.equal(L.canShrink(label), true, 'the label cannot shrink below its text in the flex row (min-width: 0)');
      const spills = L.overflows(nightItem(doc), width - 20); // .sidebar-menu's 10px side paddings
      assert.deepEqual(spills, [], `the Night watch row spills:\n${spills.join('\n')}`);
    });
  }
  test(`#214 the Night watch item's tooltip carries the full label (${lang})`, () => {
    const dict = require(path.join(I18N, `${lang}.json`));
    assert.equal(dict['nav.nightwatch'], LABELS[lang]);
    assert.ok(dict['nav.nightwatch.title'].includes(LABELS[lang]), `nav.nightwatch.title does not contain "${LABELS[lang]}"`);
  });
}

test('#214 every .nav-badge keeps its text on one line and does not shrink (Backlog count, Oracle unread, preview "lab", night watch)', () => {
  const doc = sidebar('en', 200);
  const L = layoutOf(styleSheet(SHEETS));
  const badges = elements(doc).filter((e) => e.classes.has('nav-badge'));
  assert.equal(badges.length, 4);
  const broken = badges
    .filter((b) => L.computed(b).wrap !== 'nowrap' || L.computed(b).flexShrink !== 0)
    .map((b) => `${[...b.classes].join('.')}: white-space ${L.computed(b).wrap}, flex-shrink ${L.computed(b).flexShrink}`);
  assert.deepEqual(broken, []);
});

test('#214 the label rule cuts only the class-less label: the Run item\'s dot, count and gates keep their content', () => {
  // the Run item of index.html: its label is the class-less span, the others carry a class
  const doc = parseHtml('<nav class="sidebar" style="width: 200px"><div class="sidebar-footer"><button id="nav-run" class="nav-item nav-run st-idle" data-view="run"><span id="nav-run-dot" class="status-dot"></span><span data-i18n="shell.run">Run</span><span id="nav-run-count" class="nav-run-count">2</span><span id="nav-run-gates" class="nav-gates" role="button">1</span></button></div></nav>');
  const L = layoutOf(styleSheet(['style.css']));
  const run = byId(doc, 'nav-run');
  const runLabel = run.children.find((c) => c.tag === 'span' && c.classes.size === 0);
  assert.equal(L.truncates(runLabel), true, 'the Run label is not cut with "…" like the other labels');
  const cut = ['nav-run-dot', 'nav-run-count', 'nav-run-gates']
    .filter((id) => L.computed(byId(doc, id)).overflowX !== 'visible' || L.truncates(byId(doc, id)));
  assert.deepEqual(cut, [], 'a classed span of the Run item is clipped by the label rule');
});

test('#214 the one-line rule is on the shared .nav-badge of style.css, for every sidebar badge', () => {
  const doc = sidebar('en', 200);
  const L = layoutOf(styleSheet(['style.css']));
  const backlog = byId(doc, 'nav-backlog-unpushed');
  assert.equal(L.computed(backlog).wrap, 'nowrap', 'style.css .nav-badge has no white-space: nowrap');
  assert.equal(L.computed(backlog).flexShrink, 0, 'style.css .nav-badge has no flex: none');
});
