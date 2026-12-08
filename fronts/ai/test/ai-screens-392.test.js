// #392 (#409, #410, #411): the developer's own tests of the AI screens, on the whole page
// (agent-chat-page-harness.js: index.html in the mini DOM, every script, a fake window.api).
// - Agents (#409): the search and the origin filter (All / System / Mine / Workflows) narrow the list
//   without a new api.listAgents call; a workflow agent's secondary action is in its ⋯ menu.
// - Skills (#409): "Used by" names the agents that list the skill; the search and the use filter.
// - Usage (#410): in Tokens mode the two figures are labelled tokens, never cost; every price input has
//   its <label>; gh not signed in reads "GitHub CLI is not signed in" with a way to Settings.
// - Night watch (#411): off, the end time field shows before the switch is touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
const night = require('@craftorio/engine/domains/night/night-watch');

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const WF = { file: 'flow.yaml', name: 'Flow' };
const AGENTS = [
  { id: 'supervisor', name: 'Supervisor', system: true, skills: [] },
  { id: 'helper', name: 'Helper', description: 'Writes the release notes', skills: ['notes'] },
  { id: `workflow:${WF.file}:developer`, key: 'developer', name: 'developer', system: false, readOnly: true, workflow: WF,
    provider: 'claude', model: 'claude-opus-5-5', effort: 'high', session: 'persistent', capabilities: 'tools: read · web: off · mcp: none', skills: ['tdd'] },
];
const SKILLS = [
  { id: 'notes', name: 'notes', description: 'Release notes', files: [] },
  { id: 'tdd', name: 'tdd', description: 'Test first', files: [] },
  { id: 'lonely', name: 'lonely', description: 'Nobody uses it', files: [] },
];

async function openView(view, api) {
  const page = await loadPage({ api });
  page.run(`showView('${view}')`);
  await settle(20);
  return page;
}
const cardIds = (page, sel) => [...page.$(sel).querySelectorAll('[data-id]')].map((c) => c.getAttribute('data-id'));
function type(page, sel, value) {
  const input = page.$(sel);
  assert.ok(input, `${sel} is drawn`);
  input.value = value;
  input.dispatchEvent(new page.sandbox.Event('input', { bubbles: true }));
}
const pick = (page, filter, origin) => page.$(`[data-testid="${filter}"] [data-origin="${origin}"]`).click();

test('#409 Agents: the search narrows the list by name or description, without asking the API again', async () => {
  const page = await openView('agents', { listAgents: async () => AGENTS, listSkills: async () => SKILLS });
  assert.deepEqual(cardIds(page, '#agents-list').sort(), AGENTS.map((a) => a.id).sort());
  const before = page.callsTo('listAgents').length;
  type(page, '[data-testid="agents-search"]', 'release');
  assert.deepEqual(cardIds(page, '#agents-list'), ['helper']);
  type(page, '[data-testid="agents-search"]', 'nothing like this');
  assert.ok(page.$('[data-testid="agents-no-match"]'), 'an empty result says no agent matches');
  assert.equal(page.callsTo('listAgents').length, before, 'no new api.listAgents call');
});

test('#409 Agents: the origin filter keeps System, Mine or Workflows agents, its button pressed', async () => {
  const page = await openView('agents', { listAgents: async () => AGENTS, listSkills: async () => SKILLS });
  pick(page, 'agents-origin-filter', 'system');
  assert.deepEqual(cardIds(page, '#agents-list'), ['supervisor']);
  pick(page, 'agents-origin-filter', 'mine');
  assert.deepEqual(cardIds(page, '#agents-list'), ['helper']);
  pick(page, 'agents-origin-filter', 'workflows');
  assert.deepEqual(cardIds(page, '#agents-list'), [AGENTS[2].id]);
  assert.equal(page.$('[data-testid="agents-origin-filter"] [data-origin="workflows"]').getAttribute('aria-pressed'), 'true');
  assert.equal(page.$('[data-testid="agents-origin-filter"] [data-origin="all"]').getAttribute('aria-pressed'), 'false');
});

test('#409 Agents: a workflow agent has "Duplicate as mine" as a button and a named ⋯ menu; a user agent\'s trash is in its menu', async () => {
  const page = await openView('agents', { listAgents: async () => AGENTS, listSkills: async () => SKILLS });
  const wf = [...page.$('#agents-list').querySelectorAll('[data-id]')].find((c) => c.getAttribute('data-id') === AGENTS[2].id);
  assert.ok(wf.querySelector('button[data-testid="agent-duplicate"]'), 'Duplicate as mine is a real button');
  const facts = clean(textOf(wf));
  // the engine writes "mcp: none"; the catalog's English reads "MCP: none" (agents.cap_mcp)
  assert.match(facts, /MCP: none/, 'the capabilities line goes through the catalog');
  assert.doesNotMatch(facts, /mcp: none/);
  const helper = () => [...page.$('#agents-list').querySelectorAll('[data-id]')].find((c) => c.getAttribute('data-id') === 'helper');
  const more = helper().querySelector('[data-testid="agent-card-menu"]');
  assert.ok(more.getAttribute('aria-label'), 'the ⋯ button has a name');
  assert.equal(helper().querySelector('[data-testid="agent-menu-remove"]'), null, 'closed menu: no Move to trash drawn');
  more.click();
  await settle(5);
  assert.ok(helper().querySelector('[data-testid="agent-menu-remove"]'), 'the open menu has Move to trash');
  assert.equal(helper().querySelector('[data-testid="agent-card-menu"]').getAttribute('aria-expanded'), 'true');
});

test('#409 Skills: "Used by" names the agents; the search and the use filter narrow the list', async () => {
  const page = await openView('skills', { listAgents: async () => AGENTS, listSkills: async () => SKILLS });
  const usedBy = (id) => clean(textOf([...page.$('#skills-list').querySelectorAll('[data-id]')].find((c) => c.getAttribute('data-id') === id).querySelector('[data-testid="skill-used-by"]')));
  assert.match(usedBy('notes'), /Helper/);
  assert.match(usedBy('tdd'), /developer/);
  type(page, '[data-testid="skills-search"]', 'helper');
  assert.deepEqual(cardIds(page, '#skills-list'), ['notes'], 'the search reads the using agents too');
  type(page, '[data-testid="skills-search"]', '');
  pick(page, 'skills-origin-filter', 'unused');
  assert.deepEqual(cardIds(page, '#skills-list'), ['lonely']);
  pick(page, 'skills-origin-filter', 'workflows');
  assert.deepEqual(cardIds(page, '#skills-list'), ['tdd']);
  pick(page, 'skills-origin-filter', 'mine');
  assert.deepEqual(cardIds(page, '#skills-list'), ['notes']);
  const card = page.$('#skills-list [data-id="notes"]');
  assert.ok(card.querySelector('button[data-testid="skill-edit"]'), 'Edit is a real button');
  assert.equal(card.querySelector('.danger'), null, 'no red Remove on the card');
});

const USAGE = {
  month: '2026-12',
  providers: [{ id: 'claude', name: 'Claude Code', installed: true, costReported: false, budget: {},
    month: { tokens: { input: 1000, output: 200, total: 1200 }, costUsd: 0.5 }, today: { tokens: { input: 10, output: 5, total: 15 }, costUsd: 0.01 },
    models: [{ model: 'claude-opus-5-5', month: { tokens: { input: 1000, output: 200, total: 1200 }, costUsd: 0.5 } }] }],
  prices: {},
  runs: [],
};

async function openUsage(settings, actions) {
  const page = await loadPage({ api: { getUsage: async () => USAGE, getSettings: async () => ({ ...settings }), getActionsUsage: async () => actions } });
  page.sandbox.__u = USAGE;
  page.run("state.usageScope = 'orchestrator'; state.usage = __u; renderUsage();");
  await settle(20);
  return page;
}
const statLabels = (page) => [...page.$('#usage-cards [data-provider="claude"]').querySelectorAll('.u-stat label')].map((l) => clean(textOf(l)));

test('#410 Usage: in Tokens mode the figures are labelled tokens, never cost; in Dollars mode cost', async () => {
  const tokens = await openUsage({}, { error: 'x' });
  const t = statLabels(tokens);
  assert.equal(t.length, 3);
  for (const label of t) assert.doesNotMatch(label, /cost/i, label);
  const dollars = await openUsage({ costUnit: 'dollars' }, { error: 'x' });
  assert.ok(statLabels(dollars).some((l) => /cost/i.test(l)), 'Dollars mode keeps the cost labels');
});

test('#410 Usage: every price input has its <label>, the actions column a header', async () => {
  const page = await openUsage({}, { error: 'x' });
  const inputs = [...page.$('#usage-prices').querySelectorAll('input')];
  assert.ok(inputs.length >= 4, 'the model row and the new row');
  for (const input of inputs) {
    const id = input.getAttribute('id');
    assert.ok(id, 'each input has an id');
    const label = page.$('#usage-prices').querySelector(`label[for="${id}"]`);
    assert.ok(label && clean(textOf(label)), `input ${id} has a labelled <label>`);
  }
  const heads = [...page.$('#usage-prices').querySelectorAll('th')].map((th) => clean(textOf(th)));
  assert.ok(heads.every(Boolean), 'no empty header cell');
});

test('#410 Usage: gh not signed in reads as such, with a button to Settings; another error as it comes', async () => {
  const raw = 'gh api user failed: To get started with GitHub CLI, please run: gh auth login';
  const page = await openUsage({}, null);
  page.sandbox.__a = { error: raw };
  page.run('state.actionsUsage = __a; renderUsage();');
  const note = clean(textOf(page.$('[data-testid="usage-actions-error"]')));
  assert.match(note, /not signed in/i);
  assert.doesNotMatch(note, /To get started/);
  assert.ok(page.$('[data-testid="usage-actions-sign-in"]'), 'a button to Settings');
  page.sandbox.__a = { error: 'rate limited' };
  page.run('state.actionsUsage = __a; renderUsage();');
  assert.match(clean(textOf(page.$('[data-testid="usage-actions-error"]'))), /rate limited/);
  assert.equal(page.$('[data-testid="usage-actions-sign-in"]'), null);
});

const NIGHT = (watch) => ({
  oracle: true, watch,
  permissions: { catalog: night.PERMISSIONS, never: night.NEVER_ALLOWED, allowed: ['retry'], updatedAt: null, defaults: false },
  runs: { active: 0, waiting: 0 }, loopCap: night.LOOP_CAP, simulation: true, limits: null,
});

test('#411 Night watch: off, the end time field and Turn on show before the switch is touched', async () => {
  const page = await openView('nightwatch', { nightWatchState: async () => NIGHT({ on: false, active: false }), nightWatchReport: async () => ({ nights: [] }) });
  const until = page.$('[data-testid="nightwatch-until"]');
  assert.ok(until, 'the "On until" field shows while the watch is off');
  assert.ok(until.value, 'with its default end time');
  assert.ok(page.$('[data-testid="nightwatch-turn-on"]'), 'the primary Turn on');
  assert.equal(page.$('[data-testid="nightwatch-switch"]').checked, false, 'the switch is still off');
  assert.equal(page.$('#nw-form-cancel'), null, 'nothing to cancel yet');
  for (const help of page.document.querySelectorAll('[data-testid="nw-perm-help"]')) assert.equal(help.classList.contains('nw-cut'), false, 'permission texts are not cut');
});

// ---- acceptance tests (test writer, #392): the issue's criteria through the whole page ----

// "every action is a focusable button with a name": the controls a person acts on are <button>s
// (focusable by nature) with a visible text or an aria-label, never a clickable <div>/<span>
const nameOf = (el) => clean(el.getAttribute('aria-label') || textOf(el));
function assertNamedButtons(page, root, where) {
  const acts = [...page.$(root).querySelectorAll('[data-act], [data-origin], [role="menuitem"], [aria-haspopup]')];
  assert.ok(acts.length > 0, `${where}: actions are drawn`);
  for (const el of acts) {
    assert.equal(el.localName, 'button', `${where}: ${el.getAttribute('data-testid') || el.getAttribute('data-act') || el.getAttribute('data-origin')} is a <button>`);
    assert.ok(nameOf(el), `${where}: ${el.getAttribute('data-testid') || el.getAttribute('data-act')} has a name`);
  }
}

test('#409 acceptance: Agents\' search, filters and card actions (menu open too) are named buttons', async () => {
  const page = await openView('agents', { listAgents: async () => AGENTS, listSkills: async () => SKILLS });
  const search = page.$('[data-testid="agents-search"]');
  assert.ok(nameOf(search) || search.getAttribute('placeholder'), 'the search field has a name');
  assertNamedButtons(page, '[data-testid="agents-origin-filter"]', 'origin filter');
  page.$('#agents-list [data-id="helper"] [data-testid="agent-card-menu"]').click();
  await settle(5);
  assertNamedButtons(page, '#agents-list', 'agent cards');
});

test('#409 acceptance: Skills\' filters and card actions (menu open too) are named buttons', async () => {
  const page = await openView('skills', { listAgents: async () => AGENTS, listSkills: async () => SKILLS });
  assert.ok(nameOf(page.$('[data-testid="skills-search"]')), 'the search field has a name');
  assertNamedButtons(page, '[data-testid="skills-origin-filter"]', 'use filter');
  page.$('#skills-list [data-id="notes"] [data-testid="skill-card-menu"]').click();
  await settle(5);
  assertNamedButtons(page, '#skills-list', 'skill cards');
});

test('#409 acceptance: a skill\'s Move to trash is in its ⋯ menu and its confirmation names the agents that use it', async () => {
  const page = await openView('skills', { listAgents: async () => AGENTS, listSkills: async () => SKILLS, removeSkill: async () => ({}) });
  page.sandbox.__asked = [];
  page.run('confirmDialog = async (title, text) => { __asked.push(String(text)); return true; };');
  assert.equal(page.$('#skills-list [data-id="notes"] [data-testid="skill-menu-remove"]'), null, 'not on the card itself');
  page.$('#skills-list [data-id="notes"] [data-testid="skill-card-menu"]').click();
  await settle(5);
  page.$('#skills-list [data-id="notes"] [data-testid="skill-menu-remove"]').click();
  await settle(10);
  assert.equal(page.sandbox.__asked.length, 1, 'one confirmation');
  assert.match(page.sandbox.__asked[0], /Helper/, 'the confirmation names the agent that uses the skill');
  assert.deepEqual(page.callsTo('removeSkill').map(([id]) => id), ['notes']);
});

test('#410 acceptance: in pt-BR Tokens mode no figure sits under a "Custo" label', async (t) => {
  const page = await openUsage({}, { error: 'x' });
  page.run("I18n.setLanguage('pt-BR'); renderUsage();");
  t.after(() => page.run("I18n.setLanguage('en')"));
  await settle(5);
  const labels = statLabels(page);
  assert.ok(labels.length > 0, 'the provider card shows its figures');
  assert.ok(labels.some((l) => /m[eê]s/i.test(l)), `the labels are in pt-BR (${labels.join(' | ')})`);
  for (const label of labels) assert.doesNotMatch(label, /custo|cost/i, label);
});

test('#411 acceptance: off, "In 8 h" then "Turn the night watch on" turns it on until about 8 h from now, the switch untouched', async () => {
  const page = await openView('nightwatch', {
    nightWatchState: async () => NIGHT({ on: false, active: false }),
    nightWatchReport: async () => ({ nights: [] }),
    setOracleNightWatch: async () => ({}),
  });
  const preset = page.$('[data-testid="nightwatch-preset"]');
  assert.ok(preset, 'the "In 8 h" shortcut shows while the watch is off');
  assert.match(clean(textOf(preset)), /8/);
  const before = Date.now();
  preset.click();
  await settle(5);
  page.$('[data-testid="nightwatch-turn-on"]').click();
  await settle(20);
  const calls = page.callsTo('setOracleNightWatch');
  assert.equal(calls.length, 1, 'the watch is turned on');
  assert.equal(calls[0][0].on, true);
  const until = Date.parse(calls[0][0].until);
  const eight = 8 * 3600e3;
  // the field keeps minutes (datetime-local), so allow a couple of minutes either way
  assert.ok(Math.abs(until - (before + eight)) < 3 * 60e3, `until is about 8 h from now (${calls[0][0].until})`);
});

// review of 07f084a1d: the untouched form's end time follows the clock; the background refresh (api.onOracleChanged)
// leaves the turn-on block alone while the focus is in it. The clock is the page's own Date.now (a vm intrinsic).
async function openNightOff() {
  const page = await openView('nightwatch', { nightWatchState: async () => NIGHT({ on: false, active: false }), nightWatchReport: async () => ({ nights: [] }) });
  const refresh = page.handlers.onOracleChanged?.[0];
  assert.equal(typeof refresh, 'function', 'the screen listens to api.onOracleChanged');
  return { page, refresh };
}
const untilMs = (page) => page.run("TimeZone.parseInput(document.querySelector('#nw-until').value, TimeZone.current())");

test('#411 acceptance: an untouched end time moves with the clock, never left in the past', async () => {
  const { page, refresh } = await openNightOff();
  const first = untilMs(page);
  assert.ok(first > Date.now(), 'the default end time is ahead');
  page.sandbox.__now = Date.now() + 2 * 864e5;
  page.run('Date.now = () => __now;');
  await refresh();
  await settle(5);
  const later = untilMs(page);
  assert.ok(later > page.sandbox.__now, `two days later the end time is still ahead (${page.$('#nw-until').value})`);
  assert.ok(later > first, 'it moved forward');
});

test('#411 acceptance: the background refresh does not redraw the turn-on block while the focus is in it', async () => {
  const { page, refresh } = await openNightOff();
  const field = page.$('#nw-until');
  const before = field.value;
  field.focus();
  page.sandbox.__now = Date.now() + 2 * 864e5;
  page.run('Date.now = () => __now;');
  await refresh();
  await settle(5);
  assert.equal(page.$('#nw-until') === field, true, 'the focused field is the same element (not redrawn)');
  assert.equal(page.$('#nw-until').value, before);
  field.blur();
  await refresh();
  await settle(5);
  assert.equal(page.$('#nw-until') === field, false, 'without the focus the refresh redraws');
});

test('#411 Night watch: on, there is no turn-on form', async () => {
  const until = new Date(Date.now() + 3600e3).toISOString();
  const page = await openView('nightwatch', { nightWatchState: async () => NIGHT({ on: true, active: true, until }), nightWatchReport: async () => ({ nights: [] }) });
  assert.equal(page.$('[data-testid="nightwatch-until"]'), null);
});
