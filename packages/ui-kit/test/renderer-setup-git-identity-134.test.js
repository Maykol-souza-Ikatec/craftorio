// #134 (acceptance tests, written before the code): the first-run Setup's Versioning step (packages/ui-kit/setup.js,
// the Git card) warns "No commit identity" when Git has no usable commit identity, with the two commands that fix it,
// so agents do not commit as `<user>@<host>.local` (an address GitHub links to no account).
//
// Contract assumed: env:details gives the git entry `identity: { name, email, problem }` and, only when problem is
// non-null ('missing' | 'machine'), `identityCommands`: [`git config --global user.name "…"`,
// `git config --global user.email "…"`]. The Git card (data-testid="setup-cli-git") then shows the text
// "No commit identity" (English interface) and both commands; with problem null it shows no such warning.
// Driven on the real page (renderer-app-harness.js); markup read as strings (page-pieces.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./renderer-app-harness');
const H = require('./page-pieces');

const READY = (id, name, extra = {}) => ({ id, name, path: `/usr/bin/${id}`, version: '1.0.0', connected: true, auth: true, ...extra });
const NAME_CMD = 'git config --global user.name "Your Name"';
const EMAIL_CMD = 'git config --global user.email "you@example.com"';

async function openVersioning(git) {
  let saved = { setupDone: true, language: { interface: 'en' } };
  const app = loadApp({
    api: {
      getSettings: async () => JSON.parse(JSON.stringify(saved)),
      setSettings: async (patch) => { saved = { ...saved, ...JSON.parse(JSON.stringify(patch || {})) }; return JSON.parse(JSON.stringify(saved)); },
      listWorkflows: async () => [],
      listProjects: async () => [],
      envDetails: async () => JSON.parse(JSON.stringify([
        READY('claude', 'Claude Code'), READY('codex', 'Codex CLI'), READY('grok', 'Grok Build'),
        READY('gh', 'GitHub CLI'), READY('glab', 'GitLab CLI'), git, READY('gitleaks', 'gitleaks'),
      ])),
      machineProfile: async () => ({ line: '8 cores' }),
    },
  });
  await app.boot();
  app.run('confirmDialog = async () => true;');
  if (app.sandbox.I18n.getLanguage() !== 'en') app.sandbox.I18n.setLanguage('en');
  await app.run('window.Setup.open("versioning")');
  await app.settle(20);
  assert.equal(app.run('window.Setup.isOpen()'), true, 'the Setup is open');
  return app;
}

const gitCardText = (app) => {
  const html = String(app.el('#setup-modal #setup-body').innerHTML || '');
  const el = H.findEl(html, (e) => e.attrs['data-testid'] === 'setup-cli-git');
  assert.ok(el, 'the Git card is drawn');
  return H.visibleText(el.inner).replace(/\s+/g, ' ');
};

test('#134 Setup: the Git card warns "No commit identity" and shows both git config commands', { timeout: 30000 }, async () => {
  const app = await openVersioning(READY('git', 'Git', {
    auth: false,
    identity: { name: null, email: null, problem: 'missing' },
    identityCommands: [NAME_CMD, EMAIL_CMD],
  }));
  const text = gitCardText(app);
  assert.equal(text.includes('No commit identity'), true, `the warning: ${text}`);
  assert.equal(text.includes(NAME_CMD), true, `the user.name command: ${text}`);
  assert.equal(text.includes(EMAIL_CMD), true, `the user.email command: ${text}`);
});

test('#134 Setup: a Git card with a good identity shows no "No commit identity" warning', { timeout: 30000 }, async () => {
  const app = await openVersioning(READY('git', 'Git', {
    auth: false,
    identity: { name: 'Eduardo', email: 'eduardo@example.com', problem: null },
  }));
  const text = gitCardText(app);
  assert.equal(text.includes('No commit identity'), false, `no warning: ${text}`);
});
