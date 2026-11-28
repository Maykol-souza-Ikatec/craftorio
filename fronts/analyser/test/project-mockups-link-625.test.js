// #625 (D1) gave the project Overview a Mockups button (data-testid="project-mockups") that opened Plan & Design ›
// Mockups for the page's project. The project screen's tabs (the owner's redesign of 2026-11-28) took it out of the
// page's head: Mockups has its own menu entry under Plan & Design, and the head keeps Open folder and Start
// workflow only. On the real page (packages/ui-kit/test/renderer-app-harness.js), set up as project-tabs-730.test.js does.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

const PROJECTS = [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/one', folder: 'C:/work/one', exists: true, isGit: true }];

async function projectPage() {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => PROJECTS,
      getSettings: async () => ({ lastProject: 'p1' }),
      listProjectRuns: async () => ({ runs: [], project: PROJECTS[0], local: { ahead: 0, base: 'main', issues: [] } }),
      getBacklog: async () => ({ platform: 'github', syncedAt: '2026-10-01T00:00:00Z', issues: [], epics: [] }),
      getRepositoryPerformance: () => new Promise(() => {}),
      envDetails: async () => [],
      architectureFacts: async () => ({ state: 'not-git', model: null, exclude: [], gate: [] }),
      architectureReport: async () => ({ report: null, findings: [], gone: [], runsSince: null, previousId: null }),
      architectureCity: async () => ({ state: 'not-git', model: null, validation: null, refresh: null, mapRun: null }),
      architectureEstimate: async () => ({ estimate: null }),
      listMockups: async () => [],
    },
  });
  await app.boot();
  app.run("openProjectView('p1')");
  await app.settle(10);
  return app;
}

test('the project page\'s head has Open folder and Start workflow, and no Mockups button (Mockups is in the menu)', async () => {
  const app = await projectPage();
  const head = String(app.el('#project-head').innerHTML || '');
  assert.equal(head.includes('id="pv-open-folder"'), true, 'Open folder');
  assert.equal(head.includes('id="pv-start"'), true, 'Start workflow');
  assert.equal([...app.elements.values()].some((e) => String(e.innerHTML || '').includes('data-testid="project-mockups"')), false, 'no Mockups button');
});
