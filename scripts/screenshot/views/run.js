// Screenshot seed of the Run screen (--view run): a live simulated run started from the Start panel
// (--workflow, --pipeline, --then, --input), its gates approved as they come but the one of --stop-at,
// where it captures, with demo screenshots (not with --no-demo-shots) and a scratch workspace (#201).
// `live`: no finished run is recorded, the default --wait is longer, --stop-at and --input apply.
// --workflow backlog-refresh.yaml: the project is a clone of a local folder with no remote (#63), so
// --stop-at no_platform_repo shows the gate that stops the run before the review.
// --mode ci-wait (#184): a simulated Remote Feature run whose PR has no check registered yet
// (mockSequences.probes: every pr_checks poll of the step ci answers none), captured once its Merge
// station says "waiting for the PR's checks (none yet)"; started with api.startRun, as the E2E steps do,
// since the Start panel has no probe scenario.

const fs = require('fs');
const path = require('path');
const { demoEvidence, gitRepo, writeDemoPackage } = require('../helpers');

// #63: the project's folder as a clone whose `origin` is a local folder that is on no platform
function demoLocalOrigin(ws, folder) {
  const source = path.join(ws.root, 'my-projects', 'demo-app');
  gitRepo(source)(['init', '-q', '-b', 'main']);
  const git = gitRepo(folder);
  git(['init', '-q', '-b', 'main']);
  git(['remote', 'add', 'origin', source]);
}

// #166: --stop-at dependency_gate shows the "New dependency" gate with demo facts (the simulation-only hook
// CRAFTORIO_E2E_DEPENDENCY_CHANGES, engine/simulation.js): a clean new direct package, a typosquat with an
// install script and few downloads, and a clean version bump (listed with no warning)
const clean = { publishedDaysAgo: 2000, weeklyDownloads: 2000000, maintainerChangedDaysAgo: null, signatures: 'valid', advisories: [], installScript: null };
const DEMO_DEPENDENCY_CHANGES = [
  { name: 'zod', version: '3.23.8', from: null, direct: true, reason: 'validate the /health endpoint\'s query parameters', registry: clean, alternatives: [] },
  { name: 'lodahs', version: '1.0.2', from: null, direct: true, reason: 'deep-merge the config objects',
    registry: { ...clean, publishedDaysAgo: 6, weeklyDownloads: 41, maintainerChangedDaysAgo: 3, installScript: 'node setup.js' }, alternatives: ['lodash', 'structuredClone'] },
  { name: 'express', version: '4.21.2', from: '4.19.2', direct: true, reason: 'bump express to 4.21.2', registry: clean, alternatives: [] },
];

function seed({ args, project, ws }) {
  writeDemoPackage(project.folder);
  if (args.workflow === 'backlog-refresh.yaml') demoLocalOrigin(ws, project.folder);
  if (args.stopAt === 'dependency_gate') process.env.CRAFTORIO_E2E_DEPENDENCY_CHANGES = JSON.stringify(DEMO_DEPENDENCY_CHANGES);
}

// #184: the run polls its PR's checks with none registered; the capture waits for the station's words
const CI_WAIT_TEXT = "waiting for the PR's checks";

async function openCiWait(page) {
  const { args, js, pause, project } = page;
  await js(`
    await api.setSettings({ simulationMode: true });
    const out = await api.startRun({
      file: 'feature.yaml', mock: true, projectId: ${JSON.stringify(project.id)},
      inputs: { task: 'Add a /health endpoint', repo_path: ${JSON.stringify(project.folder)}, mode: 'remote' },
      mockSequences: { probes: { ci: ['none'] } },
    });
    if (!out?.runId) throw new Error('the run did not start: ' + JSON.stringify(out));
    window.showRun(out.runId, { running: true });`);
  const approve = setInterval(() => js(`
    document.querySelector('#run-gates:not(.hidden) .run-gate .run-gate-actions button[data-choice]:not(:disabled), #run-gates:not(.hidden) .run-gate .run-gate-actions button[data-answer="true"]:not(:disabled)')?.click();`).catch(() => {}), 1000);
  try {
    let shown = false;
    for (const end = Date.now() + Math.max(args.wait, 60000); !shown && Date.now() < end;) {
      await pause(1000);
      shown = await js(`return [...document.querySelectorAll('[data-testid="run-station"]')].some((s) => s.textContent.includes(${JSON.stringify(CI_WAIT_TEXT)}))`);
    }
    if (!shown) throw new Error('the run never waited for its PR\'s checks');
    await pause(1000);
  } finally {
    clearInterval(approve);
  }
}

async function open(page) {
  if (page.args.mode === 'ci-wait') return openCiWait(page);
  const { args, js, pause, project, runDirs } = page;
  // a live simulated run started from the Start panel; gates are approved as they come
  await js(`
    // a pipeline is the Start panel's option "pipe:<file>" (start-drawer.js); never an Electron
    // argument: one with a colon makes Electron exit before this script runs
    await api.setSettings({ simulationMode: true, lastWorkflow: ${JSON.stringify(args.pipeline ? `pipe:${args.pipeline}` : args.workflow)} });
    openDrawer(); // #412: Start left the top bar
    await new Promise((r) => setTimeout(r, 500));
    document.querySelector('#project-select').value = ${JSON.stringify(project.id)};
    // the workflow's main field: in-task, or another one (backlog-refresh's focus)
    document.querySelector('#inputs-form [data-testid="start-main-input"]').value = 'Add a /health endpoint';
    for (const [k, val] of Object.entries(${JSON.stringify(args.inputs)})) {
      const el = document.getElementById('in-' + k);
      if (!el) throw new Error('the workflow has no input ' + k);
      el.value = val;
    }
    document.querySelector('#mock-toggle').checked = true;
    if (${JSON.stringify(args.then || '')}) drawerChain().set({ action: 'workflow', workflow: ${JSON.stringify(args.then || '')} });
    if (!document.body.classList.contains('sim-mode')) throw new Error('simulation mode is off: refusing to start a real run');
    document.querySelector('#btn-start').click();`);
  // --stop-at: that step's gate stays open and the capture happens once it shows
  const approve = setInterval(() => js(`
    for (const card of document.querySelectorAll('#run-gates:not(.hidden) .run-gate')) {
      if (${JSON.stringify(args.stopAt || '')} && card.querySelector('.run-gate-head')?.textContent.includes(${JSON.stringify(`step: ${args.stopAt}`)})) continue;
      card.querySelector('.run-gate-actions button[data-choice]:not(:disabled), .run-gate-actions button[data-answer="true"]:not(:disabled)')?.click();
      break;
    }`).catch(() => {}), 1000);
  try {
    if (args.stopAt) {
      let shown = false;
      for (const end = Date.now() + Math.max(args.wait, 45000); !shown && Date.now() < end;) {
        await pause(1000);
        shown = await js(`return [...document.querySelectorAll('#run-gates .run-gate-head')].some((h) => h.textContent.includes(${JSON.stringify(`step: ${args.stopAt}`)}))`);
      }
      if (!shown) throw new Error(`the run never waited at ${args.stopAt}`);
      // demo screenshots in the live run, for its gate's Artifacts panel and the viewer
      const live = runDirs()[0];
      if (live && args.demoShots) {
        await demoEvidence(page, live);
        await js(`ArtifactsPanel.refreshRun(${JSON.stringify(path.basename(live))}); window.mountGateScenarios?.(document)`);
      }
      // a live run with a worktree has a scratch workspace (#201; a simulated run has none): a few
      // demo files, for the Run screen's "Scratch workspace" line
      if (live) {
        for (const [rel, text] of [['workspace/skills/code-review/SKILL.md', '# Code review\n'], ['workspace/workflows/software-development.yaml', 'name: demo\n'], ['user-data/Local State', '{}']]) {
          fs.mkdirSync(path.dirname(path.join(live, 'scratch', rel)), { recursive: true });
          fs.writeFileSync(path.join(live, 'scratch', rel), text.repeat(400));
        }
        await js('scratchOfRun.clear(); renderRunSummary()');
      }
      await pause(2500); // the gate's Artifacts panel and changed files load
    } else await pause(args.wait);
  } finally {
    clearInterval(approve);
  }
}

module.exports = {
  live: true,
  modes: ['ci-wait'],
  open,
  seed,
};
