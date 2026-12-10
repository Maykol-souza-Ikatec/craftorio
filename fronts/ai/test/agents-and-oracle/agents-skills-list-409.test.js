// #409, after the change: the edges of the Agents and Skills lists' search and filters (a search that
// matches the description in any case, one that matches nothing, a search combined with an origin
// filter, the field kept while typing) and my agent's ⋯ menu "Move to trash".
// Through the whole page (packages/ui-kit/test/agent-chat-page-harness.js), with the fixtures of
// list-screen-helpers-409.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./list-screen-helpers-409');
const { settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const T = { timeout: 60000 };
const AGENTS = ['Supervisor', 'Security Auditor', 'Release Scribe', 'Implementer'];
const SKILLS = ['code-review', 'release-notes'];
const shown = (page, view, names) => {
  const text = h.visibleText(page.$(view));
  return names.filter((n) => text.includes(n));
};

async function type(page, field, value) {
  field.value = value;
  field.dispatchEvent(new page.sandbox.Event('input', { bubbles: true }));
  await settle();
}

test('#409 the Agents search matches the description, whatever the case', T, async () => {
  const page = await h.openScreen('agents');
  await type(page, h.searchField(page, '#view-agents'), 'INJECTION');
  assert.deepEqual(shown(page, '#view-agents', AGENTS), ['Security Auditor']);
});

test('#409 an Agents search that matches nothing lists no agent and says so', T, async () => {
  const page = await h.openScreen('agents');
  await type(page, h.searchField(page, '#view-agents'), 'zzz-nothing');
  assert.deepEqual(shown(page, '#view-agents', AGENTS), []);
  assert.match(h.squash(h.visibleText(page.$('#view-agents'))), /No agent matches/);
});

test('#409 the Agents search and the origin filter combine', T, async () => {
  const page = await h.openScreen('agents');
  h.filterControl(page, '#view-agents', 'Mine').click();
  await settle();
  await type(page, h.searchField(page, '#view-agents'), 'changelog');
  assert.deepEqual(shown(page, '#view-agents', AGENTS), ['Release Scribe']);
  await type(page, h.searchField(page, '#view-agents'), 'Supervisor');
  assert.deepEqual(shown(page, '#view-agents', AGENTS), [], 'a system agent stays out of "Mine" even when it matches the search');
});

test('#409 typing in the Agents search keeps the same field with its text (the list redraws, not the field)', T, async () => {
  const page = await h.openScreen('agents');
  const field = h.searchField(page, '#view-agents');
  await type(page, field, 'Aud');
  const after = h.searchField(page, '#view-agents');
  assert.equal(after === field, true, 'the search field is not redrawn while typing');
  assert.equal(after.value, 'Aud');
});

test('#409 my agent\'s ⋯ menu offers "Move to trash", whose confirmation names the agent', T, async () => {
  const page = await h.openScreen('agents');
  h.menuButton(h.itemOf(page.$('#view-agents'), 'Security Auditor')).click();
  await settle();
  const menu = h.openMenus(page.document);
  const trash = menu.entries.find((e) => h.accessibleName(e, page.document) === 'Move to trash');
  assert.ok(trash, `the menu has a "Move to trash" entry (menu: ${menu.text})`);
  trash.click();
  await settle();
  assert.match(h.squash(h.visibleText(page.$('#confirm-modal'))), /Security Auditor/);
});

test('#409 the Skills search matches the description, whatever the case', T, async () => {
  const page = await h.openScreen('skills');
  await type(page, h.searchField(page, '#view-skills'), 'CHECKLIST');
  assert.deepEqual(shown(page, '#view-skills', SKILLS), ['code-review']);
});

test('#409 a Skills search that matches nothing lists no skill and says so', T, async () => {
  const page = await h.openScreen('skills');
  await type(page, h.searchField(page, '#view-skills'), 'zzz-nothing');
  assert.deepEqual(shown(page, '#view-skills', SKILLS), []);
  assert.match(h.squash(h.visibleText(page.$('#view-skills'))), /No skill matches/);
});

test('#409 a skill no agent uses says so in "Used by"', T, async () => {
  const skills = [...h.SKILLS(), { id: 'orphan-skill', name: 'orphan-skill', description: 'Nobody uses it.', body: '#', path: '/ws/skills/orphan-skill', files: [] }];
  const page = await h.openScreen('skills', { skills });
  const row = h.squash(h.visibleText(h.itemOf(page.$('#view-skills'), 'orphan-skill')));
  assert.deepEqual(AGENTS.filter((n) => row.includes(n)), [], `orphan-skill names no agent (row: ${row})`);
  assert.match(row, /No agent/);
});
