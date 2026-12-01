# The light path of a Feature run (#148)

A small issue without screens skips the warm-up, the screenshots, the build and the evidence; the `route` and `complexity` inputs and the `light_path` filter.

- **Inputs** (`workflows/feature.yaml`, `.craftorio/workflows/ai-development-local-hero.yaml` and
  `-remote-hero.yaml`, group How it runs): `route` (`auto` by default, `full`, `light`) and `complexity`
  (a number, the issue's `complexity:n` label; `0`: unknown). The input is named `route`, not `path`: an
  input named like /path|dir/ is filled with the project folder and drawn as a folder picker.
- **The rule** (`packages/engine/engine/light-path.js` `lightPath(inputs, develop)`, pure): `full` and
  `light` force the path; `auto` takes the light path for complexity 1 or 2 when neither the issue's
  `## Expected files` nor the files develop changed are under `ui_folders` (`uiFiles`). Unknown
  complexity (0) keeps the full path.
- **The routes**: the `light_path` template filter (`inputs | light_path(steps.develop)`) in the `when:`
  of the transitions. `red_check` goes to `develop` instead of `warm_up`; every route to
  `developer_screenshots` carries `and not (inputs | light_path(steps.develop))` (except the mockup
  self-check's way back); every route to `build` has a twin before it that goes to `verify_change` with
  the same `set:` (`goto:` takes no template). The build's own retries and `build_failed` are untouched.
  The tests, `rule_check`, `docs_check`, `secret_scan`, `code_review`, the suite, e2e and `verify_change`
  stay; the owner's gate in validated mode stays (its route goes through `secret_scan`).
- **Said in the log**: `resolveInputs` (`run/setup.js`) pushes the decision and its reason to the run's
  notices, emitted at the start before any step; `decideAfterStep` (after each agent step, with #81's
  test command decision) logs "back to the full path …" once when a light run's change touches a UI
  folder, and from then on the filter is false, so the existing `ui_files` routes take the screenshots,
  the build and the evidence.
- **Not covered**: `test_order: code_first` starts at `warm_up` (`starts:`), so that mode keeps it; no
  entry point fills `complexity` yet (the backlog's and the roadmap's `complexityOf` could).
