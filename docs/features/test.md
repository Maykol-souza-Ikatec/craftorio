---
order: 255.5
---

<!-- section:workflows -->
## Test (`workflows/test.yaml`)

Code & Build (#283), the default workflow of a `test` issue (missing coverage, the E2E epic #271). It
writes tests only, in its own worktree of the local base: the test writer reads the gaps the issue
names (files, screens, scenarios; coverage when the project has it) and writes the missing tests on
the branch `test-<run_id>`. It carries `edits_code: false`: a turn that changes a file outside
`tests_paths` is sent back (at most twice, then the step fails). A test that fails because of a real
bug is not fixed: `file_fix_issue` files one `fix` issue per bug and the test writer drops that test.
Then the orchestrator runs exactly the new files on the current code (`green`, `expect: green`) and
three more times, alone (`stable`, `runs: 3`): a file that passes in one run and fails in another is
flaky and goes back to the test writer, fixed or dropped (at most `max_rounds`, then a human gate).
Green and stable: the branch merges into the local base. It never pushes, tags or publishes.
