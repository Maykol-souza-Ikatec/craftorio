// #518: a lab screen's sidebar entry (view-registry.js: the icon, the label span and the LAB badge, a flex .nav-item)
// cut its label to make room for the badge: in pt-BR "Caixa de entrada" read "Caixa de en…" in the 200 px sidebar.
// A lab entry's label must be readable whole next to its badge.
// The sidebar is the real one (renderer-app-harness.js boots the page, the fronts register their entries); the
// entry's markup is then cascaded with the page's stylesheet by css-layout.js (no browser; 7 px per character).
// Width: the sidebar (200, its right border 1) minus .sidebar-menu's side paddings (20) and the entry's (20).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, navEntries } = require('../renderer-app-harness');
const { parseHtml, styleSheet, layoutOf, textOf, CH } = require('../css-layout.js');

const ROOM = 200 - 1 - 20 - 20;
const px = (v) => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : 0; };

for (const [lang, label] of [['en', 'Inbox'], ['pt-BR', 'Caixa de entrada']]) {
  test(`#518 a lab entry's label is not cut by its LAB badge in the sidebar (${lang})`, async () => {
    const app = loadApp();
    const entry = navEntries(app.defs).find((e) => e.id === 'inbox');
    assert.ok(entry?.lab, 'Inbox is a lab screen with a sidebar entry');
    app.run(`I18n.setLanguage('${lang}')`);
    assert.equal(app.run("I18n.t('nav.inbox')"), label);
    // the entry as view-registry.js writes it: the icon, the label, the LAB badge
    const html = `${entry.icon || ''}<span>${label}</span>${app.sandbox.ViewRegistry.LAB_BADGE}`;
    const item = parseHtml(`<button class="nav-item" data-view="inbox">${html}</button>`).children[0];
    const L = layoutOf(styleSheet(['style.css']));
    const kids = item.children.filter((c) => c.tag);
    const span = kids.find((c) => c.tag === 'span' && !c.attrs.class);
    const badge = kids.find((c) => c.classes.has('nav-lab'));
    assert.ok(span && badge, `the entry has a label and a LAB badge: ${html}`);
    const gap = 10; // .nav-item's gap
    // the row's items: a badge placed out of the flow (position: absolute, a corner tag) takes none of its room
    const row = kids.filter((c) => !/^(absolute|fixed)$/.test(L.computed(c).position));
    const others = row.filter((c) => c !== span).reduce((sum, c) => sum + (c === badge ? textOf(c).length * CH + px(L.computed(c).padL) + px(L.computed(c).padR) : L.minContent(c)), 0);
    const room = ROOM - others - gap * (row.length - 1);
    const need = textOf(span).length * CH;
    assert.ok(room >= need, `"${textOf(span)}" needs ${need}px; the icon, the LAB badge and the gaps leave it ${room}px of the ${ROOM}px entry, so it is cut with "…"`);
  });
}
