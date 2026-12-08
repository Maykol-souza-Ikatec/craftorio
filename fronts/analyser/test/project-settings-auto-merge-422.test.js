// #422: the project's auto-merge in its settings (fronts/analyser/views/project/project-settings.js, Advanced › Runs).
// Save sends `patch.autoMerge` { enabled, method, require_review_score? } only when the controls differ from what the
// form opened with (the owner's saved choice, else the repository manifest's `auto_merge`): an untouched control
// never pins the manifest's value, so later edits of .craftorio/project.yaml still apply.
//
// Harness: packages/ui-kit/test/renderer-app-harness.js, as project-settings-base-behind-805.test.js (an element's
// value is what the test sets, the markup is read as a string): each test sets the controls to what the screen shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

const project = (extra) => ({ id: 'p1', name: 'Shop', description: '', repo: 'https://github.com/o/shop.git', folder: 'C:/p/shop', exists: true, isGit: true, ...extra });

async function onSettings(extra = {}) {
  const updates = [];
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      getSettings: async () => ({ setupDone: true }),
      listProjects: async () => [project(extra)],
      updateProject: async (id, patch) => { updates.push(JSON.parse(JSON.stringify([id, patch]))); return { ...project(extra), ...patch }; },
    },
  });
  await app.boot();
  app.run("showView('projects')");
  await app.settle(10);
  app.run("window.Actions.call('openProject', 'p1', { settings: true })");
  await app.settle(20);
  return { app, updates };
}

// the controls as the person leaves them, then Save → the patch's autoMerge (null when not sent)
async function save(app, { on, method, score = '' }) {
  app.el('#ps-name').value = 'Shop';
  app.el('#ps-folder').value = 'C:/p/shop';
  app.el('#ps-auto-merge').checked = on;
  app.el('#ps-auto-merge-method').value = method;
  app.el('#ps-auto-merge-score').value = score;
  await app.el('#ps-form').onsubmit({ preventDefault() {} });
  await app.settle(10);
}
const sentAutoMerge = (updates) => [updates.length, updates[0]?.[1]?.autoMerge ?? null];

test('#422 Settings: saving with the manifest\'s auto-merge untouched sends no autoMerge (the manifest keeps applying)', async () => {
  const { app, updates } = await onSettings({ manifest: { auto_merge: { enabled: true, method: 'rebase', require_review_score: 80 } } });
  await save(app, { on: true, method: 'rebase', score: '80' });
  assert.deepEqual(sentAutoMerge(updates), [1, null]);
});

test('#422 Settings: saving with auto-merge off and untouched sends no autoMerge', async () => {
  const { app, updates } = await onSettings();
  await save(app, { on: false, method: 'squash' });
  assert.deepEqual(sentAutoMerge(updates), [1, null]);
});

test('#422 Settings: changing the merge method over the manifest\'s value sends the whole option', async () => {
  const { app, updates } = await onSettings({ manifest: { auto_merge: { enabled: true, method: 'rebase' } } });
  await save(app, { on: true, method: 'merge' });
  assert.deepEqual(sentAutoMerge(updates), [1, { enabled: true, method: 'merge' }]);
});

test('#422 Settings: turning auto-merge on with a minimum review score sends it', async () => {
  const { app, updates } = await onSettings();
  await save(app, { on: true, method: 'squash', score: '75' });
  assert.deepEqual(sentAutoMerge(updates), [1, { enabled: true, method: 'squash', require_review_score: 75 }]);
});

test('#422 Settings: turning off an auto-merge the owner saved sends enabled false', async () => {
  const { app, updates } = await onSettings({ autoMerge: { enabled: true, method: 'squash' } });
  await save(app, { on: false, method: 'squash' });
  assert.deepEqual(sentAutoMerge(updates), [1, { enabled: false, method: 'squash' }]);
});
