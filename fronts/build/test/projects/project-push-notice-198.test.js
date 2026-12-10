// #198: a project's page (fronts/analyser/views/project/project.js) shows the clone's push check as the onboarding
// saw it (api.onboardingStatus(<project>): pushCheck, transport): project-push-notice when runs cannot push to
// origin, with project-push-switch-ssh when its SSH URL can (a click calls api.switchToSshOnboarding(<project>)),
// project-clone-transport (SSH or HTTPS, and why); while the check runs (checking) the page reads the status again
// by itself, without an onboarding:changed event; a project with no onboarding shows nothing. On the real page
// (renderer-app-harness), as project-next-steps-deps-30.test.js drives it.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { pageMarkup, clickRendered } = require('../../../analyser/test/project-page-helpers');

const PID = 'p1';
const SSH_URL = 'git@github.com:o/widgets.git';
const BASE = { id: PID, name: 'Widgets', repo: 'https://github.com/o/widgets.git', folder: '/ws/repos/widgets', exists: true, workflows: [{ name: 'feature', category: 'build', variant: 'local-code' }] };
const clone = (x) => JSON.parse(JSON.stringify(x));

const FAILED_SSH = {
  pushCheck: {
    status: 'failed', ok: false,
    reason: "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
    fix: 'Run `gh auth setup-git` so git pushes with the gh login, or set the remote to its SSH URL.',
    switchToSsh: { url: SSH_URL },
  },
  transport: { kind: 'https', reason: 'no SSH key: HTTPS with the gh login' },
};

async function projectPage({ status = async () => null, switchSsh = async () => null, lang = 'en' } = {}) {
  const statusCalls = [];
  const switchCalls = [];
  const app = loadApp({
    api: {
      listProjects: async () => [clone(BASE)],
      onboardingStatus: async (id) => { statusCalls.push(id); return status(id, statusCalls.length); },
      switchToSshOnboarding: async (id) => { switchCalls.push(id); return switchSsh(id); },
      refactorProposals: async () => [],
      getBacklog: async () => ({ issues: [] }),
      refactorCadence: async () => ({ on: false, every: 10, since: null }),
      listDiscoveryCards: async () => [],
      listDiscoveryWaiting: async () => [],
    },
    storage: { 'craftorio.nextSteps': JSON.stringify({ [PID]: 'open' }) },
  });
  await app.boot();
  if (lang !== 'en') app.sandbox.I18n.setLanguage(lang);
  app.run(`openProjectView(${JSON.stringify(PID)})`);
  await app.settle(30);
  return { app, statusCalls, switchCalls };
}

const byTestId = (app, id) => H.findEl(pageMarkup(app, { defs: false }), (e) => e.attrs['data-testid'] === id);
const notice = (app) => byTestId(app, 'project-push-notice');
const switchButton = (app) => byTestId(app, 'project-push-switch-ssh');
const transport = (app) => byTestId(app, 'project-clone-transport');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('#198 an origin that cannot push while SSH can: the notice, the fix and an enabled Switch to SSH button', { timeout: 30000 }, async () => {
  const { app } = await projectPage({ status: async () => clone(FAILED_SSH) });
  const el = notice(app);
  assert.equal(el === null, false, 'project-push-notice is shown');
  assert.equal(H.visibleText(el.inner).includes('gh auth setup-git'), true, H.visibleText(el.inner));
  const b = switchButton(app);
  assert.equal(b === null, false, 'project-push-switch-ssh is shown');
  assert.equal(H.visibleText(b.inner), 'Switch to SSH');
  assert.equal('disabled' in b.attrs, false, 'the button is enabled');
});

test('#198 the clone\'s transport and its reason are said on the page', { timeout: 30000 }, async () => {
  const { app } = await projectPage({ status: async () => clone(FAILED_SSH) });
  const el = transport(app);
  assert.equal(el === null, false, 'project-clone-transport is shown');
  const text = H.visibleText(el.inner);
  assert.equal(text.includes('HTTPS'), true, text);
  assert.equal(text.includes('no SSH key: HTTPS with the gh login'), true, text);
});

test('#198 a push check that failed with no SSH URL that pushes: the notice without Switch to SSH', { timeout: 30000 }, async () => {
  const { switchToSsh, ...noSsh } = FAILED_SSH.pushCheck;
  const { app } = await projectPage({ status: async () => ({ pushCheck: noSsh, transport: null }) });
  assert.equal(notice(app) === null, false, 'project-push-notice is shown');
  assert.equal(switchButton(app) === null, true, 'no project-push-switch-ssh');
});

test('#198 clicking Switch to SSH calls the service for this project, then the notice leaves once the check passes', { timeout: 30000 }, async () => {
  let switched = false;
  const { app, switchCalls } = await projectPage({
    status: async () => (switched ? { pushCheck: { status: 'ok', ok: true }, transport: { kind: 'ssh', reason: 'SSH key found' } } : clone(FAILED_SSH)),
    switchSsh: async () => { switched = true; return null; },
  });
  await clickRendered(app, switchButton(app));
  await app.settle(20);
  assert.deepEqual(switchCalls, [PID]);
  assert.equal(notice(app) === null, true, 'project-push-notice left');
  const text = H.visibleText(transport(app)?.inner || '');
  assert.equal(text.includes('SSH key found'), true, text);
});

test('#198 a Switch to SSH the service refuses: the page reads the check again and keeps the notice', { timeout: 30000 }, async () => {
  const { app, switchCalls } = await projectPage({
    status: async () => clone(FAILED_SSH),
    switchSsh: async () => { throw new Error('git remote set-url failed'); },
  });
  await clickRendered(app, switchButton(app));
  await app.settle(20);
  assert.deepEqual(switchCalls, [PID]);
  assert.equal(notice(app) === null, false, 'project-push-notice stays');
  const b = switchButton(app);
  assert.equal(b === null, false, 'the button is offered again');
  assert.equal('disabled' in b.attrs, false, 'and enabled');
});

test('#198 a push check still running: the page reads the status again by itself until the result', { timeout: 30000 }, async () => {
  const { app, statusCalls } = await projectPage({
    // the page's first reads (n 1, 2) find the check running; a later one, its result
    status: async (id, n) => (n >= 3 ? clone(FAILED_SSH) : { pushCheck: { status: 'checking' }, transport: null }),
  });
  assert.equal(notice(app) === null, true, 'no notice while checking');
  const before = statusCalls.length;
  await wait(2500);
  await app.settle(30);
  assert.equal(statusCalls.length > before, true, `onboardingStatus read again (${before} → ${statusCalls.length})`);
  if (notice(app) === null) { await wait(2500); await app.settle(30); }
  assert.equal(notice(app) === null, false, 'the notice shows once the check failed');
  assert.equal(switchButton(app) === null, false, 'with Switch to SSH');
});

for (const [name, status] of [
  ['a project with no onboarding (the status rejects)', async () => { throw new Error('no onboarding state'); }],
  ['an onboarding status that answers nothing', async () => null],
  ['a push check that passed', async () => ({ pushCheck: { status: 'ok', ok: true }, transport: null })],
]) {
  test(`#198 ${name}: no push notice nor transport`, { timeout: 30000 }, async () => {
    const { app } = await projectPage({ status });
    assert.equal(notice(app) === null, true, 'no project-push-notice');
    assert.equal(switchButton(app) === null, true, 'no project-push-switch-ssh');
    assert.equal(transport(app) === null, true, 'no project-clone-transport');
  });
}

test('#198 in pt-BR the Switch to SSH button is in the interface language', { timeout: 30000 }, async () => {
  const { app } = await projectPage({ status: async () => clone(FAILED_SSH), lang: 'pt-BR' });
  const b = switchButton(app);
  assert.equal(b === null, false, 'project-push-switch-ssh is shown');
  assert.equal(H.visibleText(b.inner), 'Trocar para SSH');
});
