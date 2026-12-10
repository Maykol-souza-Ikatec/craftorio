// #121 acceptance, written before the code: Settings › General › Workspace folder › Change… while workflows
// run says "Cannot change the workspace while workflows are running." in English in the Português (Brasil)
// interface. The refusal is thrown by the service (packages/engine/service/areas/workspace.js setWorkspace;
// apps/desktop/host/main.js 'workspace:change' throws the same sentence) and the General tab shows it
// (views/settings/settings.js changeWorkspace → #ws-error).
// Seam: the service area's own refusal with the interface in pt-BR, arriving in the renderer the way an IPC
// handler's thrown Error does (as renderer-settings-workspace-refused-106.test.js), on the whole page
// (agent-chat-page-harness.js) in pt-BR. Whether the service words it in the interface language or the
// screen does, what the General tab shows must be Portuguese. English is checked as a guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { textOf } = require('../mini-dom');
const { loadPage, settle } = require('../agent-chat-page-harness');

const CURRENT = { root: '/home/me/craftorio-workspace', runs: '/r', repos: '/p', projects: '/pr', skills: '/s', agents: '/a', workflows: '/w', registry: 'reg' };
const ENGLISH = /Cannot change the workspace while workflows are running/;

test.afterEach(() => I18n.setLanguage('en'));

// what the service throws when the owner changes the workspace while a run is going
function refusal(lang) {
  I18n.setLanguage(lang);
  const area = require('@craftorio/engine/service/areas/workspace')({ isRunning: () => true });
  try {
    area.setWorkspace({ root: '/elsewhere' });
  } catch (e) {
    return String(e?.message || e);
  }
  assert.fail('setWorkspace refuses while workflows run');
}

async function shown(lang) {
  const reason = refusal(lang);
  const page = await loadPage({ api: { getWorkspace: async () => CURRENT, changeWorkspace: async () => { throw new Error(`Error invoking remote method 'workspace:change': Error: ${reason}`); } } });
  page.sandbox.__lang = lang;
  page.run('I18n.setLanguage(__lang)');
  page.run("showView('settings')");
  await settle(20);
  page.$('#btn-ws-change').onclick();
  await settle(20);
  return { error: textOf(page.$('#ws-error')).replace(/\s+/g, ' ').trim(), path: textOf(page.$('#set-ws-path')) };
}

test('#121 pt-BR: Settings › General does not say "Cannot change the workspace while workflows are running."', { timeout: 60000 }, async () => {
  const { error, path } = await shown('pt-BR');
  assert.notEqual(error, '', 'the General tab says why the workspace did not change');
  assert.equal(ENGLISH.test(error), false, error);
  assert.equal(path, CURRENT.root, 'the current workspace stays');
});

test('#121 guard: in English Settings › General says the workspace cannot change while workflows run', { timeout: 60000 }, async () => {
  assert.match((await shown('en')).error, ENGLISH);
});
