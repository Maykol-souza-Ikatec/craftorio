// #392 (#409, #412): the developer's own tests of the review's fixes, on the whole page
// (agent-chat-page-harness.js: index.html in the mini DOM, every script, a fake window.api).
// - #409: Skills whose agents cannot be read hide "Used by" and the filter by use, and say so.
// - #412: "Search settings" finds an Agents & CLIs row (a CLI's name) before that section was opened.
const test = require('node:test');
const assert = require('node:assert/strict');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const SKILLS = [{ id: 'notes', name: 'notes', description: 'Release notes', files: [] }];

test('#409 Skills: agents that cannot be read hide "Used by" and the use filter, and a note says so', async () => {
  const page = await loadPage({ api: { listSkills: async () => SKILLS, listAgents: async () => { throw new Error('down'); } } });
  page.run("showView('skills')");
  await settle(20);
  assert.equal(page.document.querySelectorAll('[data-testid="skill-card"]').length, 1, 'the skill is listed');
  assert.equal(page.$('[data-testid="skill-used-by"]'), null, 'no "Used by" line (never "Unused" by mistake)');
  assert.ok(page.$('[data-testid="skills-origin-filter"]').classList.contains('hidden'), 'the filter by use is hidden');
  const note = page.$('[data-testid="skills-usage-unknown"]');
  assert.equal(note.classList.contains('hidden'), false, 'the note shows');
  assert.ok(clean(textOf(note)), 'with its text');
});

test('#412 Settings: a CLI\'s name finds its Agents & CLIs row before that section was opened', async () => {
  const tools = [
    { id: 'claude', name: 'Claude Code', path: 'C:/bin/claude.exe', version: '1.0.0', connected: true, auth: true },
    { id: 'codex', name: 'Codex CLI', path: 'C:/bin/codex.exe', version: '1.0.0', connected: true, auth: true },
  ];
  const page = await loadPage({ api: { getSettings: async () => ({ setupDone: true }), envDetails: async () => JSON.parse(JSON.stringify(tools)) } });
  page.run("showView('settings')");
  await settle(20);
  assert.equal(page.$('#set-orchestrator .s-row'), null, 'Agents & CLIs has not drawn its rows yet');
  const input = page.$('[data-testid="settings-search"]');
  input.value = 'codex';
  input.dispatchEvent(new page.sandbox.Event('input', { bubbles: true }));
  assert.equal(page.$('.settings-tab[aria-current="page"]')?.getAttribute('data-stab'), 'agents', 'the section opens at once');
  await settle(20);
  const marked = page.document.querySelectorAll('.s-row.s-row-match');
  assert.equal(marked.length, 1, 'once drawn, one row is marked');
  assert.match(clean(textOf(marked[0])), /codex/i, 'the Codex row');
});
