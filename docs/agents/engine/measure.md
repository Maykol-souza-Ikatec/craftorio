# The measure step (#281)

How the perf workflow measures a command before and after a change and gates on the issue's target, with no agent.

- A **measure step** (`type: measure`, no agent, no model call; `runMeasureStep` in `run/measure-step.js`,
  the pure helpers in `packages/engine/engine/measure-step.js`): the rendered `command` runs `runs` times
  (a template allowed, default 5) in the run's checkout, or on the base with `checkout: base` (`suiteBase`
  of checkout.js), one log per run under `logs/measure-<step>-<visit>-<i>.log` (a `step.log` event each).
- **Numbers**: `parseMeasure` reads the last line of the log that is a JSON object and keeps its numeric
  fields (lower is better, the first is the target's measure); a run that printed none is timed
  (`wall_ms`). `summarize` gives each measure `{ n, median, min, max, spread }` (spread = max − min, the
  noise; an even count takes the mean of the two middle values).
- **Gate**: with `compare` (a template of the baseline's output, `"{{ steps.baseline.output | to_json }}"`),
  `compareMeasures` compares the medians: the first measure's gain must reach `target` (percent) or, with
  no target, exceed the baseline's spread; any other measure whose median got worse by more than its
  spread is a regression and fails the step. `measureTable` renders the before/after Markdown table.
  Without `compare` the step records the baseline and passes.
- Output `{ kind: 'measure', status: pass | fail | blocked, round, command, runs, dir, measures, metric,
  target_pct, gain_pct, regressions, table, message, reason? }`. A command that exits non-zero, times out
  or has no checkout is `blocked` with its `reason`. A simulated run runs nothing and passes
  (`simulated: true`, empty table).
- The perf workflow routes a `fail` back to the developer (`max_visits: 3`), then to the `perf_blocked`
  human gate with the table; `outputs.before`, `after` and `table` land in `summary.json`, the table in the
  review's prompt and the pull request's body (fragments/pr-pipeline.yaml).
