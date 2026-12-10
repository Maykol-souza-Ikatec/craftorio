// #514: a layout sweep at 1366x768 and 1024x768 found, on the Roadmap and the Backlog:
// - an item's issue line (li.rm-issue, backlog-roadmap.js rowHtml: the number, the title, the type chip of
//   backlog-issue-type.js and the "Outside" badge of backlog-outside.js) is a flex row whose badges never shrink, so
//   the title got 0 px at 1366 ("feat · Funcionalidade" is 153 px): the title must keep room, the badges give way;
// - at 1024 the stage's rows (.rm-row, .rm-group-rows min-width 1040px) did not fit the 732px card and scrolled it;
// - an open item's "no estimate yet" (.rm-meter-note) was cut to "ainda se…";
// - the five-column Backlog board left a card's title ~77px beside its checkbox, number and menu;
// - the Product Owner's round button (.po-fab, fixed at the bottom right) covered the last row: no room under it.
// No browser: @craftorio/ui-kit/test/css-layout.js cascades the app's stylesheets onto the markup the views build and
// estimates widths at 7 px per character. It counts @media / @container rules as always on, so the row's tracks are
// read here from backlog.css itself: the top-level .rm-row / .rm-group-rows, or those of an `@container rm-card
// (max-width: N)` block when the card is N px or narrower.
//
// Widths (style.css and backlog.css): the window minus the sidebar (200), .view's side paddings (64), .rm-stage's
// border and paddings (26) and .rm-group's border (2) is the stage card: 1366 → 1074, 1024 → 732.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseHtml, styleSheet, layoutOf, elements, textOf, px, CH } = require('@craftorio/ui-kit/test/css-layout.js');

const SHEETS = ['style.css', 'views/backlog/backlog.css'];
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'views', 'backlog', 'backlog.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CHROME = 200 + 64 + 26 + 2; // sidebar, .view paddings, .rm-stage border + paddings, .rm-group border
const card = (win) => win - CHROME;
const RUN_PAD = 32; // .rm-cell-run's 16px side paddings
const GAP = 6; // a flex line's column gap, assumed (the helper does not read gap)
const TITLE_MIN = 10 * CH; // ten characters of a title, at the least

const LANGS = {
  en: { type: 'Feature', outside: 'Outside', none: 'no estimate yet' },
  'pt-BR': { type: 'Funcionalidade', outside: 'De fora', none: 'ainda sem estimativa' },
};
const TITLE = 'Oracle: answer a question about the roadmap from the stage menu';

// ---- the row's tracks, read from backlog.css for a card width --------------------------------------------------
function blocks(css) {
  const top = [];
  const inContainer = [];
  let depth = 0;
  let at = null;
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') {
      const head = css.slice(start, i).trim();
      if (depth === 0 && head.startsWith('@')) at = head;
      else if (depth === 0 || at) (at ? inContainer : top).push({ at, sel: head, body: css.slice(i + 1, css.indexOf('}', i)) });
      depth++;
      start = i + 1;
    } else if (css[i] === '}') {
      depth--;
      if (depth === 0) at = null;
      start = i + 1;
    }
  }
  return { top, inContainer };
}
function declFor(cardWidth, selector, prop) {
  const { top, inContainer } = blocks(CSS);
  const re = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`);
  const pick = (list) => list.filter((b) => b.sel.split(',').map((s) => s.trim()).includes(selector)).map((b) => re.exec(b.body)?.[1].trim()).filter(Boolean).pop();
  const narrow = inContainer.filter((b) => {
    const m = /^@container\s+rm-card\s*\(\s*max-width:\s*(\d+)px\s*\)/.exec(b.at || '');
    return m && cardWidth <= Number(m[1]);
  });
  return pick(narrow) || pick(top) || '';
}
// the tracks' widths in a row of `row` px: fixed px tracks first, the fr tracks share the rest (at least their min)
function tracks(template, row) {
  const list = template.match(/minmax\([^)]*\)|\S+/g) || [];
  const parsed = list.map((t) => {
    const mm = /^minmax\(\s*([^,]+),\s*([\d.]+)fr\s*\)$/.exec(t);
    if (mm) return { fr: Number(mm[2]), min: px(mm[1]) || 0 };
    if (/fr$/.test(t)) return { fr: parseFloat(t), min: 0 };
    return { fixed: px(t) || 0 };
  });
  const fixed = parsed.reduce((s, t) => s + (t.fixed || 0), 0);
  const frs = parsed.reduce((s, t) => s + (t.fr || 0), 0);
  return { fixed, widths: parsed.map((t) => (t.fr ? Math.max(t.min, ((row - fixed) * t.fr) / frs) : t.fixed)), mins: parsed.reduce((s, t) => s + (t.fr ? t.min : t.fixed), 0) };
}
function rowLayout(win) {
  const c = card(win);
  const minWidth = px(declFor(c, '.rm-group-rows', 'min-width')) || 0;
  const row = Math.max(c, minWidth);
  const t = tracks(declFor(c, '.rm-row', 'grid-template-columns'), row);
  return { card: c, row, minWidth, runCell: t.widths[0] - RUN_PAD, need: Math.max(minWidth, t.mins) };
}

// ---- a flex row's lines: what each item ends up with ----------------------------------------------------------
// the items' hypothetical sizes (basis: a length, else their text), clamped by min-width and max-width: 100%; one line
// when the row does not wrap (items with min-width: auto keep their text, the rest shrink), else greedy lines where
// the items that grow share their line's free space
function flexWidths(L, el, width) {
  const s = L.computed(el);
  const kids = el.children.filter((c) => c.tag && L.computed(c).display !== 'none');
  const minOf = (c) => (L.canShrink(c) ? px(L.computed(c).minWidth, width) || 0 : L.minContent(c));
  const maxOf = (c) => px(L.computed(c).maxWidth, width) ?? Infinity;
  const textW = (c) => Math.max(L.minContent(c), textOf(c).trim().length * CH);
  const hyp = (c) => {
    const basis = L.computed(c).flexBasis;
    const b = basis && basis !== 'auto' ? px(basis, width) ?? 0 : textW(c);
    return Math.min(maxOf(c), Math.max(minOf(c), b));
  };
  const out = new Map();
  if (!(/wrap/.test(s.flexWrap) && s.flexWrap !== 'nowrap')) {
    const fixed = kids.filter((c) => !L.canShrink(c)).reduce((sum, c) => sum + L.minContent(c), 0) + GAP * (kids.length - 1);
    const shrinkers = kids.filter((c) => L.canShrink(c));
    const want = shrinkers.reduce((sum, c) => sum + hyp(c), 0);
    const room = Math.max(0, width - fixed);
    for (const c of kids) out.set(c, L.canShrink(c) ? Math.max(minOf(c), want ? (hyp(c) * Math.min(room, want)) / want : 0) : L.minContent(c));
    return { widths: out, lines: [kids] };
  }
  const ordered = kids.map((c, k) => ({ c, k, order: L.computed(c).order || 0 })).sort((a, b) => a.order - b.order || a.k - b.k).map((x) => x.c);
  const lines = [];
  let line = [];
  let used = 0;
  for (const c of ordered) {
    const h = hyp(c);
    if (line.length && used + GAP + h > width) { lines.push(line); line = []; used = 0; }
    used += (line.length ? GAP : 0) + h;
    line.push(c);
  }
  if (line.length) lines.push(line);
  for (const ln of lines) {
    const sizes = ln.map(hyp);
    const free = width - sizes.reduce((a, b) => a + b, 0) - GAP * (ln.length - 1);
    const grow = ln.reduce((sum, c) => sum + (L.computed(c).flexGrow || 0), 0);
    ln.forEach((c, k) => out.set(c, sizes[k] + (grow > 0 && free > 0 ? (free * (L.computed(c).flexGrow || 0)) / grow : 0)));
  }
  return { widths: out, lines };
}

// the issue line as rowHtml writes it (a linked title, the type chip, the Outside badge)
function issueLine(lang) {
  const w = LANGS[lang];
  return parseHtml(`<ul class="rm-titles one"><li class="rm-issue" draggable="true" title="#514 ${TITLE}">`
    + '<span class="rm-num mono" data-testid="roadmap-item-issue-id">#514</span>'
    + `<a class="rm-title" href="https://github.com/o/r/issues/514" target="_blank" rel="noopener" draggable="false">${TITLE}</a>`
    + `<span class="badge bl-type" data-testid="issue-type-chip" data-type="feat">feat · ${w.type}</span>`
    + `<span class="badge bl-outside" data-testid="outside-issue-badge">${w.outside}</span></li></ul>`);
}

for (const lang of Object.keys(LANGS)) {
  for (const win of [1366, 1024]) {
    test(`#514 a roadmap item's title keeps room next to its type and Outside badges (${lang}, ${win}px)`, () => {
      const L = layoutOf(styleSheet(SHEETS));
      const li = elements(issueLine(lang)).find((e) => e.classes.has('rm-issue'));
      const [num, title, ...badges] = li.children.filter((c) => c.tag);
      assert.equal(textOf(title), TITLE);
      const cell = rowLayout(win).runCell;
      const { widths, lines } = flexWidths(L, li, cell);
      assert.ok(widths.get(title) >= TITLE_MIN, `the title gets ${Math.round(widths.get(title))}px of a ${Math.round(cell)}px cell: the number and badges keep the rest (want at least ${TITLE_MIN}px)`);
      assert.ok(lines.findIndex((ln) => ln.includes(num)) === lines.findIndex((ln) => ln.includes(title)), 'the number is left alone on its line, the title under it');
      for (const b of badges) assert.ok(widths.get(b) <= cell + 0.5, `${textOf(b)} is ${Math.round(widths.get(b))}px in a ${Math.round(cell)}px cell`);
    });
  }
}

test('#514 at 1024px the roadmap rows fit the stage card instead of scrolling it sideways', () => {
  const r = rowLayout(1024);
  assert.ok(r.need <= r.card, `the rows need ${r.need}px (.rm-group-rows min-width ${r.minWidth}px, the .rm-row tracks' minimums) in a ${r.card}px card`);
  assert.ok(r.runCell >= 150, `the run cell is ${Math.round(r.runCell)}px at 1024`);
});

test('#514 at 1366px the roadmap rows keep their wide tracks (the 580px lane)', () => {
  const r = rowLayout(1366);
  assert.match(declFor(r.card, '.rm-row', 'grid-template-columns'), /580px/);
  assert.equal(Math.round(r.runCell), 228);
});

for (const lang of Object.keys(LANGS)) {
  test(`#514 an open item's "no estimate yet" is not cut in a narrow meter (${lang})`, () => {
    const L = layoutOf(styleSheet(SHEETS));
    const doc = parseHtml(`<div class="rm-meters"><div class="rm-meter" data-verdict="none"><div class="rm-meter-row"><span class="rm-meter-label">Cost</span><span class="rm-meter-value">≈ 12.3k tokens</span><span class="spacer"></span><span class="rm-meter-note muted" data-testid="roadmap-meter-none">${LANGS[lang].none}</span></div></div></div>`);
    const note = elements(doc).find((e) => e.classes.has('rm-meter-note'));
    assert.equal(L.truncates(note), false, `"${LANGS[lang].none}" ends in "…" (nowrap + ellipsis) instead of wrapping`);
    assert.equal(L.computed(note).wrap, 'wrap', 'the note cannot wrap at its spaces');
    const meter = elements(doc).find((e) => e.classes.has('rm-meter'));
    const spills = L.overflows(meter, 190);
    assert.deepEqual(spills, [], `the meter spills:\n${spills.join('\n')}`);
  });
}

test('#514 a card of the five-column Backlog board (1366px) gives its title the card\'s width', () => {
  const L = layoutOf(styleSheet(SHEETS));
  const doc = parseHtml('<div class="bl-board with-local"><section class="bl-col bl-col-todo"><div class="bl-col-body"><div class="bl-card"><div class="bl-card-head">'
    + '<input type="checkbox" class="bl-check" data-sel="57" aria-label="Select #57" /><span class="bl-num mono">#57</span>'
    + '<a class="bl-card-title" href="https://github.com/o/r/issues/57" target="_blank" rel="noopener">Security: upgrade glob 13.0.7 → 14.0.6 (CVE-2025-64756)</a>'
    + '<span class="bl-menu-wrap"><button class="btn sm ghost" type="button" data-menu="57" aria-label="Actions for #57">⋯</button></span></div></div></div></section></div>');
  const head = elements(doc).find((e) => e.classes.has('bl-card-head'));
  const title = head.children.find((c) => c.classes?.has('bl-card-title'));
  // five columns of (1366 - 200 - 64 - 4 gaps of 12) / 5 = 211px; the column's and the card's paddings and borders
  const body = (1366 - 200 - 64 - 4 * 12) / 5 - 2 - 20;
  const width = body - 2 - 20;
  const { widths } = flexWidths(L, head, width);
  assert.ok(widths.get(title) >= width - 1, `the title gets ${Math.round(widths.get(title))}px of the card's ${Math.round(width)}px beside the checkbox, number and menu`);
});

test('#514 the Backlog and the Roadmap leave room under their last row for the Product Owner\'s button', () => {
  const fab = /\.po-fab\s*\{([^}]*)\}/.exec(CSS)[1];
  const bottom = px(/bottom:\s*([^;]+)/.exec(fab)[1]);
  const height = px(/height:\s*([^;]+)/.exec(fab)[1]);
  const pad = /#view-backlog\s*\{[^}]*padding-bottom:\s*([^;]+)/.exec(CSS);
  const room = pad ? px(pad[1].trim()) : 28; // .view's own padding
  assert.ok(room >= bottom + height + 16, `the section keeps ${room}px under its content; the button covers the window's bottom ${bottom + height}px`);
});
