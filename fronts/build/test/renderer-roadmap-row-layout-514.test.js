// #514: on the Roadmap, an item's issue line (li.rm-issue, backlog-roadmap.js rowHtml: the number, the title, the
// type chip of backlog-issue-type.js and the "Outside" badge of backlog-outside.js) is a flex row where the badges
// never shrink, so the title got 0 px at 1366x768 ("feat · Funcionalidade" is 153 px) and the issue could not be
// read. The title must always keep room: the badges shrink or wrap first. At 1024x768 the stage's rows (.rm-row,
// .rm-group-rows) must fit the card instead of scrolling it sideways.
// No browser: @craftorio/ui-kit/test/css-layout.js cascades the app's stylesheets onto the markup rowHtml builds
// (its @media / @container rules count as always on) and estimates widths at 7 px per character.
//
// Widths (style.css and backlog.css): the window minus the sidebar (200), .view's side paddings (64), .rm-stage's
// border and paddings (26) and .rm-group's border (2) is the stage card; the row's fixed tracks (580 + 190 + 44)
// leave the run cell, minus its 16 px side paddings. 1366 → card 1074, title cell 228; 1024 → card 732.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseHtml, styleSheet, layoutOf, elements, textOf } = require('@craftorio/ui-kit/test/css-layout.js');

const SHEETS = ['style.css', 'views/backlog/backlog.css'];
const CHROME = 200 + 64 + 26 + 2; // sidebar, .view paddings, .rm-stage border + paddings, .rm-group border
const card = (win) => win - CHROME;
const TITLE_MIN = 10 * 7; // ten characters of the title, at the least

const LANGS = {
  en: { type: 'Feature', outside: 'Outside' },
  'pt-BR': { type: 'Funcionalidade', outside: 'De fora' },
};
const TITLE = 'Oracle: answer a question about the roadmap from the stage menu';

// the issue line as rowHtml writes it (a linked title, the type chip, the Outside badge)
function issueLine(lang) {
  const w = LANGS[lang];
  return parseHtml(`<ul class="rm-titles one"><li class="rm-issue" draggable="true" title="#514 ${TITLE}">`
    + '<span class="rm-num mono" data-testid="roadmap-item-issue-id">#514</span>'
    + `<a class="rm-title" href="https://github.com/o/r/issues/514" target="_blank" rel="noopener" draggable="false">${TITLE}</a>`
    + `<span class="badge bl-type" data-testid="issue-type-chip" data-type="feat">feat · ${w.type}</span>`
    + `<span class="badge bl-outside" data-testid="outside-issue-badge">${w.outside}</span></li></ul>`);
}

const px = (v) => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : 0; };

for (const lang of Object.keys(LANGS)) {
  for (const win of [1366, 1024]) {
    test(`#514 a roadmap item's title keeps room next to its type and Outside badges (${lang}, ${win}px)`, () => {
      const L = layoutOf(styleSheet(SHEETS));
      const doc = issueLine(lang);
      const li = elements(doc).find((e) => e.classes.has('rm-issue'));
      const title = li.children.find((c) => c.classes?.has('rm-title'));
      assert.equal(textOf(title), TITLE);
      // the row's run cell: what the fixed tracks leave of the card (never less than the rows' min-width allows)
      const row = Math.max(card(win), px(L.computed(parseHtml('<div class="rm-group-rows"></div>').children[0]).minWidth));
      const cell = row - (580 + 190 + 44) - 32;
      const wraps = /wrap/.test(L.computed(li).flexWrap || '') && L.computed(li).flexWrap !== 'nowrap';
      // on one line, the siblings that cannot shrink below their text take their width first; the title gets the rest
      const taken = wraps ? 0 : li.children.filter((c) => c.tag && c !== title && !L.canShrink(c)).reduce((sum, c) => sum + L.minContent(c), 0);
      const room = cell - taken;
      assert.ok(room >= TITLE_MIN, `the title gets ${Math.max(0, room)}px of a ${cell}px cell: the number and badges keep ${taken}px and never shrink or wrap (want at least ${TITLE_MIN}px)`);
    });
  }
}

test('#514 at 1024px the roadmap rows fit the stage card instead of scrolling it sideways', () => {
  const L = layoutOf(styleSheet(SHEETS));
  const rows = parseHtml('<div class="rm-group-rows"><div class="rm-row"></div></div>');
  const [groupRows, row] = elements(rows);
  // the fixed tracks (a minmax(0, …) or fr track can shrink)
  const tracks = String(L.computed(row).gridTemplateColumns || '').replace(/minmax\([^)]*\)/g, '').match(/\b\d+px\b/g) || [];
  const fixed = tracks.reduce((sum, t) => sum + px(t), 0);
  const need = Math.max(px(L.computed(groupRows).minWidth), fixed);
  assert.ok(need <= card(1024), `the rows need ${need}px (.rm-group-rows min-width ${L.computed(groupRows).minWidth || 'none'}, .rm-row fixed tracks ${fixed}px) in a ${card(1024)}px card`);
});
