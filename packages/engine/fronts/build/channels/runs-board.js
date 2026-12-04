// @ts-check
// The Runs board (LAB screen Workflows › Runs v2, fronts/build/views/workflows/workflows-runs.js): runs:board is the
// whole screen (summary, needs you, runs in progress by workflow, finished runs by day, the counts of
// the status chips), runs:board-detail the selected run's stations. Both only read
// (../areas/runs-board.js, ../domains/runs-board-model.js).

const {
  args,
  FLAG,
  listOf,
  nullable,
  OBJECT,
  RUN_ID,
  STRING,
} = require('@craftorio/engine/service/schemas');

const CHOICE = (values) => nullable({ type: 'string', enum: values });

module.exports = (ctx) => [
  {
    channel: 'runs:board',
    method: 'runsBoard',
    params: ['...opts'],
    schema: {
      params: args({
        status: CHOICE(['all', 'running', 'waiting', 'success', 'failed']),
        workflow: nullable(STRING),
        origin: CHOICE(['all', 'manual', 'roadmap', 'pipeline', 'child']),
        period: CHOICE(['24h', '7d', '30d', 'all']),
        q: nullable({ type: 'string', maxLength: 1000 }),
        showSim: FLAG,
        days: listOf({ type: 'string', maxLength: 10 }),
        open: nullable({ type: 'string', maxLength: 200 }),
      }),
      result: OBJECT,
    },
    fn: (opts) => ctx.runsBoard(opts || {}),
  },
  {
    channel: 'runs:board-detail',
    method: 'runsBoardDetail',
    params: ['runId'],
    schema: { params: args({ runId: RUN_ID }, ['runId']), result: nullable(OBJECT) },
    fn: ({ runId }) => ctx.runsBoardDetail(runId),
  },
];
