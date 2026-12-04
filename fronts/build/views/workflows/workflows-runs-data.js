// @ts-check
// Runs board data (LAB, views/workflows/workflows-runs.js): the one data source of the redesigned Runs screen, the
// engine's runs:board and runs:board-detail (packages/engine/fronts/build/channels/runs-board.js,
// their model packages/engine/fronts/build/domains/runs-board-model.js, which documents the shapes).
// - load(query) → the snapshot: { summary, attention[], running[] (one lane per workflow: { workflow,
//   name, columns[], runs[] }), done[] (by day: { key, day, totals, collapsed, runs[] }), counts,
//   workflows[], origins[], hiddenSim }. query: { status, workflow, origin, period, q, showSim, days }.
// - detail(runId) → the selected run with its timeline (null: no such run).
// Browser: window.RunsBoardData.
(function (root) {
  const api = () => root.api;
  async function load(query = {}) { return api().runsBoard(query); }
  async function detail(runId) { return runId ? api().runsBoardDetail(runId) : null; }
  root.RunsBoardData = { source: 'engine', load, detail };
})(window);
