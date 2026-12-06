---
order: 257
---

<!-- section:workflows -->
## Perf (`workflows/perf.yaml`)

Code & Build (#281). One performance change, measured: done only when it is faster or lighter on the
measure the issue names, without changing behaviour. Inputs: the usual issue inputs, `language`,
`measure_command` (a benchmark script, or any command whose time, memory, bundle size or tokens are
measured; empty: the test writer turns the measure the issue names into a command), `runs` (default
5) and `target` (the gain asked for on the first measure, in percent; empty: any gain beyond the
noise; anything but a number ≥ 0 blocks the measure).

1. **Pin the behaviour** (`pin_behaviour`, the test writer): tests of the code to optimize as it is
   today, written when missing, in their own commit; `green_check` (no agent) runs exactly those files
   on the unchanged code, as in Refactor (`pin_failed` asks you after two red rounds). Without a
   `measure_command`, it also returns the measure command (`measure_command` in its output).
2. **Baseline** (`baseline`, `type: measure`, no agent): the measure command runs `runs` times on the
   base checkout (`checkout: base`) when the `measure_command` input is set; when the test writer gave
   the command (its benchmark script may exist only on the run's branch), on the run's checkout, before
   any production change. An invalid `target` stops here, before any agent turn. The command prints one JSON line of numbers, lower is better, the
   target's measure first (`{"duration_ms": 120, "rss_mb": 80}`); a command that prints none is timed
   (`wall_ms`). Each measure records its median, min, max and spread (max − min). Each run has the
   step's `timeout` (default 10 min); the processes it leaves are stopped once after the runs, outside
   the timing.
3. **Optimize** (`optimize`, the developer): the change, with the pinned tests locked
   (`protect_files`) and no test edited (`edits_tests: false`); then the rule checks and the
   dependency check, as in Refactor.
4. **Measure** (`measure`, `type: measure`): the same command and runs on the change, compared with
   the baseline (`compare`). Pass: the gain meets `target` (or exceeds the noise when none) and no
   other measure got worse by more than its spread. Fail: back to `optimize` with the table, at most
   3 rounds, then **`perf_blocked`**, a human gate showing the before/after table (one more round,
   continue to the suite anyway, or stop). A measure command that fails stops there too; when the
   baseline itself failed, both retry and continue measure the baseline again.
5. **Suite, build, review, merge** as in Feature: the reviewer answers "same behaviour, and is the
   measured gain real?" with the table in its prompt; Local merges into the local base, Remote and
   Fork + PR open the pull request with the table in its body.

The run's `summary.json` records `before`, `after` and `table`. Simulated runs never execute the
measure command: the step passes with an empty table.
