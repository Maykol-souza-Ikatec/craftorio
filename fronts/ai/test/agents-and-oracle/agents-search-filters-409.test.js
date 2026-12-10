// #409 acceptance, written before the code: the Agents screen (fronts/ai/views/agents/agents.js) gets a
// search field and origin filters (System, Mine, Workflows); the workflows' agents are a table whose rows
// have real named buttons (Duplicate as mine, Edit); rare actions go in the shared ⋯ menu
// (packages/ui-kit/menu.js); every action is a focusable <button> with an accessible name; the agents'
// metadata (effort, lifetime, web, MCP) reads in the interface's language.
// Through the whole page (packages/ui-kit/test/agent-chat-page-harness.js), window.api answering the
// fixtures of list-screen-helpers-409.js. Assumed English labels: "System", "Mine", "Workflows",
// "Duplicate as mine", "Edit".
const test = require('node:test');
const assert = require('node:assert/strict');

const VIEW = '#view-agents';
const NAMES = ['Supervisor', 'Security Auditor', 'Release Scribe', 'Implementer'];
const T = { timeout: 60000 };

// which fixture agents the screen shows
function shownAgents(page) {
  const text = require('./list-screen-helpers-409').visibleText(page.$(VIEW));
  return NAMES.filter((n) => text.includes(n));
}

test('#409 the Agents screen has a labelled search field, and typing filters the list to the matching agents', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('agents');
  assert.deepEqual(shownAgents(page), NAMES, 'every agent is listed before searching');
  const field = h.searchField(page, VIEW);
  assert.ok(field, 'the Agents screen has a search field (input type="search" or role="searchbox")');
  assert.notEqual(h.accessibleName(field, page.document), '', 'the search field has an accessible name (a label or aria-label)');
  field.value = 'Auditor';
  field.dispatchEvent(new page.sandbox.Event('input', { bubbles: true }));
  await require('@craftorio/ui-kit/test/agent-chat-page-harness').settle();
  assert.deepEqual(shownAgents(page), ['Security Auditor']);
});

for (const [filter, expected] of [
  ['System', ['Supervisor']],
  ['Mine', ['Security Auditor', 'Release Scribe']],
  ['Workflows', ['Implementer']],
]) {
  test(`#409 the Agents screen's "${filter}" origin filter shows only those agents and says it is on`, T, async () => {
    const h = require('./list-screen-helpers-409');
    const page = await h.openScreen('agents');
    const control = h.filterControl(page, VIEW, filter);
    assert.ok(control, `the Agents screen has an origin filter named "${filter}" (a toggle button, radio or tab)`);
    control.click();
    await require('@craftorio/ui-kit/test/agent-chat-page-harness').settle();
    assert.deepEqual(shownAgents(page), expected);
    assert.equal(h.isOn(h.filterControl(page, VIEW, filter)), true, `"${filter}" says it is on (aria-pressed, aria-checked, aria-selected or checked)`);
  });
}

test('#409 a workflow\'s agent is a row of a table with the buttons "Duplicate as mine" and "Edit"', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('agents');
  const row = h.itemOf(page.$(VIEW), 'Implementer');
  assert.ok(row, 'the workflow agent is drawn with its action buttons');
  assert.ok(row.closest('table, [role="table"], [role="grid"]'), 'the workflow agents are a table');
  const names = h.buttonNames(row, page.document);
  assert.deepEqual(['Duplicate as mine', 'Edit'].filter((n) => !names.includes(n)), [], `the row's buttons are named Duplicate as mine and Edit (found: ${names.join(', ')})`);
});

test('#409 nothing on the Agents screen is a focusable non-control without a role: every action is a <button>', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('agents');
  const NATIVE = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary']);
  const stray = page.$(VIEW).querySelectorAll('[tabindex]')
    .filter((el) => el.getAttribute('tabindex') !== '-1' && !NATIVE.has(el.localName) && !el.getAttribute('role'))
    .map((el) => `${el.localName}.${el.className}`);
  assert.deepEqual(stray, [], 'no clickable <div tabindex="0"> cards');
  const unnamed = page.$(VIEW).querySelectorAll('button').filter(h.isShown)
    .filter((b) => !h.accessibleName(b, page.document)).map((b) => b.outerHTML.slice(0, 80));
  assert.deepEqual(unnamed, [], 'every button has an accessible name');
});

test('#409 one of my agents keeps its rare actions in a named ⋯ menu that opens the shared menu', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('agents');
  const item = h.itemOf(page.$(VIEW), 'Security Auditor');
  assert.ok(item, 'my agent is drawn with its action buttons');
  const more = h.menuButton(item);
  assert.ok(more, 'my agent has a ⋯ button that opens a menu (aria-haspopup)');
  assert.match(h.accessibleName(more, page.document), /\p{L}/u, 'the ⋯ button has an accessible name in words, not only the ⋯ sign');
  more.click();
  await require('@craftorio/ui-kit/test/agent-chat-page-harness').settle();
  assert.ok(h.openMenus(page.document).entries.length > 0, 'the ⋯ button opens a role="menu" with entries (packages/ui-kit/menu.js)');
});

test('#409 a workflow agent\'s metadata (effort, lifetime, web, MCP) reads in pt-BR, never the raw English line', T, async () => {
  const h = require('./list-screen-helpers-409');
  const textOf = async (lang) => {
    const page = await h.openScreen('agents', { lang });
    const row = h.itemOf(page.$(VIEW), 'Implementer');
    assert.ok(row, `the workflow agent is drawn with its action buttons (${lang})`);
    // the row without its buttons and menus: the agent's own facts
    return h.squash(h.visibleText(row, { skip: 'button, [role="menu"]' }));
  };
  const pt = await textOf('pt-BR');
  for (const raw of ['effort medium', 'ephemeral', 'web: off', 'mcp: none']) {
    assert.ok(!pt.includes(raw), `the pt-BR row does not show the raw "${raw}" (row: ${pt})`);
  }
  const en = await textOf('en');
  assert.notEqual(pt, en, 'the metadata is shown, and in each language its own words');
});

test('#409 a workflow agent whose session is "handoff" reads it in pt-BR words, never the raw key', T, async () => {
  const h = require('./list-screen-helpers-409');
  const agents = [...h.AGENTS().filter((a) => a.name !== 'Implementer'), h.workflowAgent({ key: 'implementer', name: 'Implementer', session: 'handoff' })];
  const page = await h.openScreen('agents', { lang: 'pt-BR', agents });
  const row = h.itemOf(page.$(VIEW), 'Implementer');
  assert.ok(row, 'the workflow agent is drawn with its action buttons');
  const pt = h.squash(h.visibleText(row, { skip: 'button, [role="menu"]' }));
  assert.doesNotMatch(pt, /\bhandoff\b/i, `the pt-BR row does not show the raw session "handoff" (row: ${pt})`);
});

// The origin filter buttons show where the keyboard is: a :focus-visible rule for them gives a visible
// indicator. --focus-ring (packages/ui-kit/style.css) is an outline shorthand ("2px solid ..."), so
// `box-shadow: var(--focus-ring)` draws nothing; `outline: none` then leaves no indicator at all.
function cssRules(file) {
  const fs = require('node:fs');
  const path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ file, selector: m[1].trim(), body: m[2] }));
}

test('#409 the origin filter buttons keep a visible keyboard focus indicator', () => {
  const rules = ['fronts/ai/views/agents/agents.css', 'packages/ui-kit/style.css'].flatMap(cssRules);
  const isFilterFocus = (sel) => sel.split(',').some((s) => /:focus-visible/.test(s) && /(\.list-toolbar|\.seg|data-origin|origin-filter)/.test(s) && /button|data-origin/.test(s));
  const focus = rules.filter((r) => isFilterFocus(r.selector));
  assert.ok(focus.length > 0, 'a :focus-visible rule styles the origin filter buttons');
  const broken = focus.filter((r) => /box-shadow\s*:\s*var\(--focus-ring\)/.test(r.body)
    || (/outline\s*:\s*(none|0)\b/.test(r.body) && !/box-shadow\s*:(?!\s*var\(--focus-ring\))\s*[^;]*\S/.test(r.body)));
  assert.deepEqual(broken.map((r) => `${r.file}: ${r.selector}`), [], 'no focus rule of the filter buttons removes the outline or uses --focus-ring (an outline shorthand) as a box-shadow');
  const shown = focus.filter((r) => /outline\s*:\s*(?!none|0\b)[^;]+/.test(r.body) || /box-shadow\s*:(?!\s*var\(--focus-ring\))\s*[^;]*\S/.test(r.body));
  assert.ok(shown.length > 0, 'a focus rule of the filter buttons draws an outline or a box-shadow');
});
