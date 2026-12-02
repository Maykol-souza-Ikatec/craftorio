# The dependency check step (#166)

How a run guards the npm packages its diff adds or changes: install scripts, malicious packages, heuristics and the gate for a new direct dependency.

- A **dependency check step** (`type: dependency_check`, no agent, no model call;
  `run/dependency-check-step.js` → `packages/engine/domains/security/dependency-guard.js`): the npm
  packages the run's diff adds or changes (package.json and the lock file, from the merge-base with
  `base` to HEAD, like the secret scan: a base that moved on does not show its changes as the branch's;
  direct and transitive, npm workspaces' own manifests count as direct), each checked with OSV (`MAL-`
  ids and advisories), `npm audit signatures` and heuristics (published less than 30 days ago, very few
  weekly downloads, a name close to a popular package, a maintainer changed recently, an install script
  not allowed yet, a source outside the registry: git, `file:` or another tarball).
- An **alias** (`lodash@npm:other`, the lock entry's `name`) is checked by its real name; the line and the
  card show the installed name (`as lodash`) and `direct` comes from the manifest's key.
- `from` (a template too) names the developer step: its answer's `new_dependencies`
  (`[{ name, reason, alternatives }]`, asked by the command guide) gives each new direct dependency's
  reason and alternatives, else its summary is the reason.
- Output `{ kind: 'dependency_check', status: pass | gate | fail | skipped, packages, reason, message,
  not_checked?, approved_keys, gate_visits }`: `fail` for a malicious package or a failed signature (back
  to the developer once, `vars.dependency_returns`, then the `dependency_found` gate); `gate` for a new
  direct dependency, a warning, an install script, or OSV or the signatures not checked (the
  `dependency_gate` gate, `dependencies: dependency_check` gives the card its packages and the checks that
  did not run; a package those checks missed shows "not checked", never "clean"). Approve allows each
  install script shown once, remembered per package and version in the workspace
  (`security/install-scripts.json`), and records the approved name@version in `approved_keys`: they open
  no gate again in the run (`gate_visits` counts the gate's answers). A clean version bump passes.
- A lookup that fails is listed in `not_checked`, never a failure. A simulated run is skipped unless the
  E2E hook `CRAFTORIO_E2E_DEPENDENCY_CHANGES` gives its facts.
- The body and both gates live in `fragments/dependency-check-pipeline.yaml`, used by feature, fix,
  refactor, security and the AI Development heroes; the reviewer's prompt lists its result as a
  required item.
- **Install scripts**: runs install with `--ignore-scripts` by default (the project's "Install
  dependencies without running their scripts", on unless turned off). The dependency cache
  (`engine/deps-cache.js`) then runs `npm rebuild` for the scripts the owner allowed (part of the cache
  key); a rebuild that fails or is stopped keeps the install in the worktree, never cached. A package the
  project already had with a script is only named in the log: the gate opens for packages the diff adds
  or changes; for an existing one, add its `name@version` to `security/install-scripts.json` or turn the
  project's option off.
- **The project's approvals (#232)**: a script also runs when the project's **base branch** approves it:
  npm's `allowScripts` in the project's `package.json`, exact `"name@version": true` (`projectApprovedScripts`
  in `domains/security/dependency-guard.js`, a `git show <base>:<project folder>/package.json`, the folder
  the dependencies install in when the project is not at the repository's root; a remote run reads
  `origin/<base>`, the local `<base>` only when `origin/<base>` does not exist, as the worktree's start
  point). The `allowScripts` rule itself is `domains/security/allow-scripts.js`, shared with the app's own
  update (`app-update.js`). So the rule is the owner's list **or** the base's approvals. A run cannot approve
  itself: an entry its own branch adds, or a version bump, counts only once the base has it (until then the
  dependency gate decides, as above). The approved scripts are part of the cache key (`scripts` facet), so
  an entry built without them is not reused once they are approved.
- **Blocked scripts are visible**: `ensureDeps` returns `scripts_blocked` (`name@version`, on a hit too),
  `entry.json` records it next to `scripts` (the ones that ran), `deps.ready` lists it and the run log
  names them. A suite failure that names a missing native module of a blocked package (`Failed to load
  native module`, `Cannot find module …/*.node`) gets `failure_kind: 'environment'` and a `cause`
  (`suite-environment.js` `environmentFailure`): feature, fix, refactor and the AI Development heroes stop
  at `check_environment` (`fragments/check-pipeline.yaml` for the first three), whose Try again reruns the
  suite, instead of sending the developer to fix it.
