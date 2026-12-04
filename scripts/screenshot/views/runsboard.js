// Screenshot seed of the Runs board (--view runsboard, LAB): the runs Workflows › Runs shows (the demo
// roadmap's runs, a parent with its child runs, a long run history, a run of unknown cost), read by
// the engine's runs:board (packages/engine/fronts/build/domains/runs-board-model.js).

const { demoRoadmap } = require('./roadmap');
const { demoUnknownCostRun } = require('./usage');
const { demoChildRuns, demoRunHistory } = require('./workflows');

function seed({ args, ws, project }) {
  demoRoadmap(ws, project.id, args.live, args.budget, args.roadmap);
  demoChildRuns(ws, project.id);
  demoRunHistory(ws, project.id);
  demoUnknownCostRun(ws, project.id);
}

module.exports = {
  modes: [],
  run: true,
  seed,
};
