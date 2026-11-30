// Screenshot seed of the sidebar's run list (--view nav-runs, #199): Home on the dashboard's demo data,
// with runs in the sidebar's list (#nav-runs) that a Retry replaced: a roadmap Retry (retryOf) of a run
// that failed at its push preflight, now at its step as "attempt 2", a third attempt of another item,
// a failed run with no newer attempt (listed as before) and a run waiting at a gate (never folded).
// The runs go into the window's state (they are not engine runs: no events are recorded for them).
// --click '[data-testid="nav-run-attempts"]' unfolds the first card's earlier attempts.

const dashboard = require('./dashboard');

const open = ({ click }) => click('.nav-item[data-view="dashboard"]');

async function afterOpen({ js, project }) {
  await js(`
    const min = (m) => Date.now() - (30 - m) * 60000;
    const project = ${JSON.stringify(project.id)};
    const add = (r, { step, gate } = {}) => {
      const v = newRunView();
      v.run = { workflow: 'software-development.yaml', projectId: project, project, inputs: {}, ...r };
      if (step) v.steps.set(step, { status: 'running' });
      if (gate) v.approvals.set('demo-gate-' + r.id, { type: 'approval.requested', approval_id: 'demo-gate-' + r.id, step_id: gate, run_id: r.id });
      state.runs.set(r.id, v);
      // a running demo run is not an engine run: keep loadActiveRuns from marking it interrupted
      if (r.status === 'running') hydrating.set(r.id, []);
    };
    const security = { workflow: 'security.yaml', title: 'Security: upgrade lodash to 4.17.21', issues: [{ number: 2405 }] };
    add({ ...security, id: '20261130-164249-67b378bf', status: 'failed', startedAt: min(0), finishedAt: min(0.05), error: 'push preflight: the remote refused the token' });
    add({ ...security, id: '20261130-164607-de19b331', status: 'running', startedAt: min(4), retryOf: '20261130-164249-67b378bf' }, { step: 'try_major' });
    const search = { title: 'Search box on the issues list', issues: [{ number: 2391 }] };
    add({ ...search, id: '20261130-151002-a1b2c3d4', status: 'failed', startedAt: min(-60), finishedAt: min(-52), error: 'suite: 3 tests failed in search.test.js' });
    add({ ...search, id: '20261130-153410-b2c3d4e5', status: 'interrupted', startedAt: min(-40), finishedAt: min(-31), retryOf: '20261130-151002-a1b2c3d4', error: 'the app closed while the run was running' });
    add({ ...search, id: '20261130-160512-c3d4e5f6', status: 'running', startedAt: min(-20), retryOf: '20261130-153410-b2c3d4e5' }, { step: 'develop' });
    add({ id: '20261130-162030-d4e5f6a7', title: 'Dark mode for the settings screen', issues: [{ number: 2398 }], status: 'failed', startedAt: min(-10), finishedAt: min(-6), error: 'code review: changes requested twice' });
    add({ id: '20261130-163115-e5f6a7b8', title: 'Export the roadmap as CSV', issues: [{ number: 2402 }], status: 'running', startedAt: min(-5) }, { gate: 'approve_plan' });
    renderNavRuns();`);
}

module.exports = {
  afterOpen,
  open,
  run: dashboard.run,
  seed: dashboard.seed,
};
