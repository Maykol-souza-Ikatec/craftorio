# The dependency check step (#166)

How a run guards the npm packages its diff adds or changes: install scripts, malicious packages, heuristics and the gate for a new direct dependency.

- A **dependency check step** (`type: dependency_check`, no agent, no model call;
  `run/dependency-check-step.js` → `packages/engine/domains/security/dependency-guard.js`): the npm
  packages the run's diff adds or changes (package.json and the lock file, `base` → HEAD, direct and
  transitive), each checked with OSV (`MAL-` ids and advisories), `npm audit signatures` and heuristics
  (published less than 30 days ago, very few weekly downloads, a name close to a popular package, a
  maintainer changed recently, an install script not allowed yet). `from` (a template too) names the
  developer step whose summary is the change's reason.
- Output `{ kind: 'dependency_check', status: pass | gate | fail | skipped, packages, reason, message,
  not_checked? }`: `fail` for a malicious package or a failed signature (back to the developer once,
  `vars.dependency_returns`, then the `dependency_found` gate); `gate` for a new direct dependency, a
  warning or an install script (the `dependency_gate` gate, `dependencies: dependency_check` gives the
  card its packages; Approve allows each install script shown once, remembered per package and version
  in the workspace); a clean version bump passes.
- A lookup that fails is listed in `not_checked`, never a failure. A simulated run is skipped unless the
  E2E hook `CRAFTORIO_E2E_DEPENDENCY_CHANGES` gives its facts.
- The body and both gates live in `fragments/dependency-check-pipeline.yaml`, used by feature, fix,
  refactor, security and the AI Development heroes; the reviewer's prompt lists its result as a
  required item. Runs install with `--ignore-scripts` by default.
