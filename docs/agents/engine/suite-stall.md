# A suite round stopped, not timed out (#570)

When the orchestrator stops a suite round: only once nothing moved, never for its total time (owner: a suite is deterministic, its total time is not a reason to stop it).

- **No limit on the total time**: a suite round (a run's suite step, the base check, the Roadmap's
  base check) has none unless the step writes a `timeout:` (a person's own workflow; the bundled
  workflows write none in their suite steps).
- **Stopped once nothing moved** for `STALL_MS` (10 min, always above the largest per-test budget of
  test-timeouts.js, so a hung test fails by name first): no output and its process tree used under
  2% of one core (`processes.js processTreeCpu`, read every 30 s; a tree that cannot be read counts
  as moving, so silence alone never stops a runner that prints only at the end). `stallWatch` in
  `packages/engine/engine/suite-stall.js` follows the tree for `runCommand`
  (`packages/engine/engine/suite-run-command.js`).
- **What it says**: the log's header and the `suite: … (round n, idle limit 10 min, log …)` line say
  it, the run chat shows it (`runchat.orch_stall`), the output has `stalled`, `idle_ms`, `stall_ms`
  and, when none of its tests failed, `no_failed_test` (message "was stopped … nothing moved for
  10 min, in <files> (<n> passed, <m> left); no test failed"; feature.yaml's E2E step sends it to
  `test_failed`, not to the healer). A cut round names the test files still running.
- **Kept limits**: the isolated re-runs of a cut round (#396, `rerunAlone`) and the base check's
  second round keep their own per-file timeouts (3× its recent alone runs, at least 2 min).
- Details of the suite step: [suite-step.md](suite-step.md).
