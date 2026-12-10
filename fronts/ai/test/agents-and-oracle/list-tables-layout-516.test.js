// #516: the Agents and Skills tables keep their header over their columns and stay inside their box.
// The screens are drawn on the whole page (packages/ui-kit/test/agent-chat-page-harness.js, with the
// fixtures of list-screen-helpers-409.js); their markup is then cascaded with the page's stylesheets
// by packages/ui-kit/test/css-layout.js (no browser here).
// - Agents: a workflow's agents table is an ARIA table whose head and rows are each their own grid
//   (.agents-row). Separate grids only line up when no column is sized by its content: an `auto`
//   (or min-/max-content, fit-content) track is as wide as that one row's content, so the head's
//   "Skills" and "Actions" sat up to ~220 px away from the rows' cells. A shared grid (subgrid) or a
//   template whose every track has a fixed minimum keeps them aligned.
// - Skills: the table grows to its content's width (no-wrap cells, long words); inside the view it
//   has to scroll in a box of its own (overflow-x: auto, as .table-wrap does for Analytics' sessions)
//   inside the view, instead of only the view's own scroll, which lets it run past the right margin.
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./list-screen-helpers-409');
const { parseHtml, styleSheet, elements, describe } = require('@craftorio/ui-kit/test/css-layout.js');

const T = { timeout: 60000 };

// the top-level tracks of a grid-template-columns value (repeat() expanded when its count is a number)
function tracks(template) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const c of `${template} `) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (/\s/.test(c) && depth === 0) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += c;
  }
  return out.flatMap((tr) => {
    const m = /^repeat\(\s*(\d+)\s*,\s*([\s\S]*)\)$/.exec(tr);
    return m ? Array.from({ length: Number(m[1]) }, () => tracks(m[2])).flat() : [tr];
  });
}

const CONTENT = /^(auto|min-content|max-content)$/;
// is this track as wide as its row's own content?
function contentSized(track) {
  if (CONTENT.test(track) || /^fit-content\(/.test(track)) return true;
  if (/^[\d.]+fr$/.test(track)) return true; // 1fr is minmax(auto, 1fr)
  const m = /^minmax\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(track);
  if (m) return CONTENT.test(m[1]) || /^(auto|min-content|max-content)$/.test(m[2]);
  return false;
}

test('#516 a workflow\'s Agents table: the head and every row share the same column widths', T, async () => {
  const page = await h.openScreen('agents');
  const root = parseHtml(page.$('#view-agents').outerHTML);
  const sheet = styleSheet(['style.css', 'views/agents/agents.css']);
  const tables = elements(root).filter((el) => el.classes.has('agents-table'));
  assert.ok(tables.length, 'the workflows\' agents tables are drawn');
  for (const table of tables) {
    const rows = elements(table).filter((el) => el.attrs.role === 'row');
    assert.ok(rows.length >= 2, 'a head and at least one row');
    const tableGrid = sheet.computed(table);
    for (const row of rows) {
      const st = sheet.computed(row);
      if (!/grid/.test(st.display)) continue;
      if (/^subgrid$/.test(st.gridTemplateColumns.trim()) && /grid/.test(tableGrid.display)) continue;
      const loose = tracks(st.gridTemplateColumns).filter(contentSized);
      assert.deepEqual(loose, [], `${describe(row)} is a grid of its own (grid-template-columns: ${st.gridTemplateColumns}): a column sized by its own content (${loose.join(', ')}) is wider in the rows than in the head, so the head's titles drift away from their cells`);
    }
  }
});

test('#516 the Skills table scrolls inside a box of its own instead of running past the screen', T, async () => {
  const page = await h.openScreen('skills');
  const root = parseHtml(page.$('#view-skills').outerHTML);
  const sheet = styleSheet(['style.css', 'views/skills/skills.css']);
  const table = elements(root).find((el) => el.tag === 'table' && el.classes.has('skills-table'));
  assert.ok(table, 'the skills table is drawn');
  // the view itself (.view { overflow: auto }) scrolls the whole screen: a table that only scrolls
  // there runs over the view's right padding, the screen's margin
  const boxes = [];
  for (let el = table.parent; el && el.tag !== '#root' && !el.classes.has('view'); el = el.parent) boxes.push(el);
  const scroller = boxes.find((el) => /^(auto|scroll)$/.test(sheet.computed(el).overflowX));
  assert.ok(scroller, `no box between the skills table and the view scrolls sideways (overflow-x: auto), so a table wider than the view runs into its right margin; boxes: ${boxes.map(describe).join(' < ')}`);
});
