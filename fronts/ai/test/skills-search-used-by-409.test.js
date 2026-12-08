// #409 acceptance, written before the code: the Skills screen (fronts/ai/views/skills/skills.js) gets a
// search field, origin filters, a "Used by" column naming the agents that use each skill, an "Edit"
// button, and its delete becomes "Move to trash" inside the shared ⋯ menu (packages/ui-kit/menu.js),
// naming the agents that use the skill: no red Remove button on each skill.
// Through the whole page (packages/ui-kit/test/agent-chat-page-harness.js), window.api answering the
// fixtures of list-screen-helpers-409.js: code-review is used by Security Auditor (mine) and Implementer
// (a workflow's), release-notes by Release Scribe. Assumed English labels: "Used by", "Edit",
// "Move to trash".
const test = require('node:test');
const assert = require('node:assert/strict');

const VIEW = '#view-skills';
const SKILL_NAMES = ['code-review', 'release-notes'];
const T = { timeout: 60000 };

function shownSkills(page) {
  const text = require('./list-screen-helpers-409').visibleText(page.$(VIEW));
  return SKILL_NAMES.filter((n) => text.includes(n));
}

test('#409 the Skills screen has a labelled search field, and typing filters the list to the matching skills', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('skills');
  assert.deepEqual(shownSkills(page), SKILL_NAMES, 'every skill is listed before searching');
  const field = h.searchField(page, VIEW);
  assert.ok(field, 'the Skills screen has a search field (input type="search" or role="searchbox")');
  assert.notEqual(h.accessibleName(field, page.document), '', 'the search field has an accessible name (a label or aria-label)');
  field.value = 'release';
  field.dispatchEvent(new page.sandbox.Event('input', { bubbles: true }));
  await require('@craftorio/ui-kit/test/agent-chat-page-harness').settle();
  assert.deepEqual(shownSkills(page), ['release-notes']);
});

test('#409 the Skills screen offers origin filters (toggle buttons, radios or tabs that say which is on)', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('skills');
  const toggles = page.$(VIEW).querySelectorAll('[aria-pressed], [role="radio"], [role="tab"], input[type="radio"]').filter(h.isShown);
  assert.ok(toggles.length >= 2, `the Skills screen has at least two origin filter controls (found ${toggles.length})`);
  assert.equal(toggles.filter(h.isOn).length >= 1, true, 'one origin filter says it is on');
});

test('#409 the Skills screen has a "Used by" column naming the agents that use each skill', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('skills');
  const headers = page.$(VIEW).querySelectorAll('th, [role="columnheader"]').filter(h.isShown).map((el) => h.squash(el.textContent));
  assert.ok(headers.includes('Used by'), `a "Used by" column header (found: ${headers.join(', ')})`);
  const review = h.squash(h.visibleText(h.itemOf(page.$(VIEW), 'code-review')));
  const notes = h.squash(h.visibleText(h.itemOf(page.$(VIEW), 'release-notes')));
  assert.deepEqual(['Security Auditor', 'Implementer'].filter((n) => !review.includes(n)), [], `code-review's row names both agents that use it (row: ${review})`);
  assert.ok(notes.includes('Release Scribe') && !notes.includes('Security Auditor'), `release-notes' row names only Release Scribe (row: ${notes})`);
});

test('#409 each skill has an "Edit" button and no Remove button of its own', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('skills');
  for (const name of SKILL_NAMES) {
    const names = h.buttonNames(h.itemOf(page.$(VIEW), name), page.document);
    assert.ok(names.includes('Edit'), `${name} has an Edit button (found: ${names.join(', ')})`);
    assert.deepEqual(names.filter((n) => /^(remove|delete|move to trash)$/i.test(n)), [], `${name} has no Remove button outside its ⋯ menu`);
  }
});

test('#409 pt-BR: no skill shows a "Remover" button of its own', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('skills', { lang: 'pt-BR' });
  const removers = page.$(VIEW).querySelectorAll('button').filter((b) => h.isShown(b) && !b.closest('[role="menu"]'))
    .map((b) => h.accessibleName(b, page.document)).filter((n) => /^(remover|excluir|apagar)$/i.test(n));
  assert.deepEqual(removers, []);
});

test('#409 a skill\'s named ⋯ menu offers "Move to trash", which names the agents that use the skill', T, async () => {
  const h = require('./list-screen-helpers-409');
  const { settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
  const page = await h.openScreen('skills');
  const more = h.menuButton(h.itemOf(page.$(VIEW), 'code-review'));
  assert.ok(more, 'code-review has a ⋯ button that opens a menu (aria-haspopup)');
  assert.match(h.accessibleName(more, page.document), /\p{L}/u, 'the ⋯ button has an accessible name in words, not only the ⋯ sign');
  more.click();
  await settle();
  const menu = h.openMenus(page.document);
  const trash = menu.entries.find((e) => h.accessibleName(e, page.document) === 'Move to trash');
  assert.ok(trash, `the menu has a "Move to trash" entry (menu: ${menu.text})`);
  trash.click();
  await settle();
  // the agents are named in the menu or in the confirmation it opens
  const said = `${menu.text} ${h.squash(h.visibleText(page.$('#confirm-modal')))}`;
  assert.deepEqual(['Security Auditor', 'Implementer'].filter((n) => !said.includes(n)), [], `moving code-review to the trash names the agents that use it (said: ${said})`);
});

// A workflow agent lists a family skill (`unit-test-writer-{{ inputs.language }}` in the YAML) by its
// family, as the engine's listAgents gives it: `unit-test-writer`. The family's skills
// (unit-test-writer-js) are used by that agent.
function withFamilySkill(h) {
  return {
    agents: [...h.AGENTS(), h.workflowAgent({ key: 'test_writer', name: 'Test Writer', skills: ['unit-test-writer'] })],
    skills: [...h.SKILLS(), { id: 'unit-test-writer-js', name: 'unit-test-writer-js', description: 'Unit tests in JavaScript.', body: '# Instructions', path: '/ws/skills/unit-test-writer-js', files: [] }],
  };
}

test('#409 a family skill (unit-test-writer-js) names the workflow agent that lists its family in "Used by"', T, async () => {
  const h = require('./list-screen-helpers-409');
  const page = await h.openScreen('skills', withFamilySkill(h));
  const row = h.squash(h.visibleText(h.itemOf(page.$(VIEW), 'unit-test-writer-js')));
  assert.ok(row.includes('Test Writer'), `unit-test-writer-js' row names Test Writer (row: ${row})`);
});

test('#409 the "Workflows" filter keeps a family skill a workflow agent uses', T, async () => {
  const h = require('./list-screen-helpers-409');
  const { settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
  const page = await h.openScreen('skills', withFamilySkill(h));
  const workflows = h.filterControl(page, VIEW, 'Workflows');
  assert.ok(workflows, 'the Skills screen has a "Workflows" origin filter');
  workflows.click();
  await settle();
  const text = h.visibleText(page.$(VIEW));
  assert.ok(text.includes('unit-test-writer-js'), 'unit-test-writer-js is listed under "Workflows"');
  assert.ok(!text.includes('release-notes'), 'release-notes (used only by my agent) is not listed under "Workflows"');
});

test('#409 moving a family skill to the trash names the workflow agent that lists its family', T, async () => {
  const h = require('./list-screen-helpers-409');
  const { settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
  const page = await h.openScreen('skills', withFamilySkill(h));
  const more = h.menuButton(h.itemOf(page.$(VIEW), 'unit-test-writer-js'));
  assert.ok(more, 'unit-test-writer-js has a ⋯ button that opens a menu');
  more.click();
  await settle();
  const menu = h.openMenus(page.document);
  const trash = menu.entries.find((e) => h.accessibleName(e, page.document) === 'Move to trash');
  assert.ok(trash, `the menu has a "Move to trash" entry (menu: ${menu.text})`);
  trash.click();
  await settle();
  const said = `${menu.text} ${h.squash(h.visibleText(page.$('#confirm-modal')))}`;
  assert.ok(said.includes('Test Writer'), `moving unit-test-writer-js to the trash names Test Writer (said: ${said})`);
});
