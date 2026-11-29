# @craftorio/engine

## 1.4.0

### Minor Changes

- 9ac413b: The Security tab suggests packages of findings (#170), by rule and without a model: the compatible upgrades of one
  package manager together, each major upgrade alone, code findings of the same rule or folder together, each secret
  alone, a malicious package alone and first. "Create issue and prioritize the package" files one issue listing every
  finding and its fix (local on a public repository, #158) and plans one Security run for all of them, with no Product
  Owner call. Findings can be unchecked from a package, a package can be made by hand from the list, and a new finding
  that fits a package planned and not started joins it. New channels `security:packages` and
  `security:createPackageIssue`; "Fix all without a major upgrade" and `security:fixAllWithoutMajor` are removed.
- 2eca82e: A security finding of a public repository is never filed as a public issue (#158). Before filing, the Security tab
  reads the repository's visibility from its platform (cached with the project; unknown counts as public). On a public
  repository "Create issue" files a local issue, labelled `security`, that the roadmap plans and the runs work on like any
  other but that is never pushed; a private repository files the platform's issue as before. On GitHub "Create advisory"
  drafts a private security advisory with the finding's details instead. A run of a local security issue is asked to keep
  its commit messages and PR description free of the vulnerability's details, and the finding's card says where it was
  filed and why.
- b754a58: A project's page gets a Security tab, between Quality and Reports (#154, phase 1 of #153). It runs security tools on
  the project, free and without AI: npm audit (pnpm audit with a pnpm lock), OSV-Scanner, gitleaks on the whole git
  history and GitHub's alerts (Dependabot, code scanning, secret scanning). The tools that fit the project are picked from
  its files, each with its state (not installed, with Install behind the run-command confirmation; never run; up to date;
  stale after new commits; running; failed) and "Run all". Their results become findings: the same vulnerability named by
  two tools is one finding, with its severity, CVSS, CVE, the fixed version, the dependency path and the tools that found
  it. A finding is new, known, fixed (no tool reports it any more, or its issue closed or its pull request merged) or has
  an accepted risk (a reason and a term of 30 to 365 days; it comes back at the end of the term or when its severity
  rises). "Create issue" and "Create issue and prioritize" file it with the suggested fix, labelled `security`; findings
  one upgrade fixes share an issue, planned on the project's Fix workflow. The Summary gains a Security card and the tab a
  count of its open findings. A secret's value never reaches the screen, the store or an issue. The tools of the next
  phases (Semgrep, Trivy, zizmor, Electronegativity, OpenSSF Scorecard, licenses, OWASP ZAP) are listed as coming.
  Severities now have four levels, in the same colours on the Quality tab: critical red, high orange, medium yellow, low
  blue.
- 862096d: A dedicated Security workflow (`security.yaml`, #159) fixes a security finding and proves it with the tool that found
  it: a branch per kind (dependency, code, secret, malicious package), a final check that runs the finding's tool and the
  dependency scanners again, a major upgrade tried on its own branch before a gate, separate gates for a secret's rotation
  and for rewriting the history, and a patch release suggested at the end. The Security tab's "Create issue and
  prioritize" plans on it with the finding's group as the run's inputs, "Fix all without a major upgrade" plans one item
  for all of them, and the roadmap row lists the item's findings.
- 03f78be: An install on the `stable` branch is told when a new release is out and can update in one click (#171). At start and
  once a day the app compares its `HEAD` with `origin/stable` (`git ls-remote`, no API, no account); a failed check
  (offline) says nothing. A new release shows "New version X.Y.Z available" with that version's CHANGELOG entry,
  Update now and Later (hidden until the next version). Update now lists the runs in progress first, then fetches,
  fast-forwards to `origin/stable`, runs `npm install` when the lock file changed and restarts; it is refused with the
  reason when the checkout has local changes or is not a fast-forward, and goes back to the previous commit when the
  install fails. On `main` the check is off by default; a packaged app links to the new release's download instead.
  Settings › About has the check's switch and the last check's time and result. New channels:
  `app-update:release-check`, `app-update:release-state`, `app-update:release-update`.

### Patch Changes

- 65ef578: The Security tab reads the merged code (#169). Run, Run all and Update the stale ones bring the project's default
  branch up to its remote first; when it cannot be fast-forwarded (uncommitted changes, another branch, diverged) the tab
  says why and names the commit the tools read. A tool is stale when its commit is behind the remote too ("N commits on
  the remote since then"). A Security run that ends with its PR merged runs that finding's tools again, and the app
  fast-forwards the default branch whenever it reads a run's PR merged. `security:run` answers the update with the same
  shape as `architecture:analyze` (`DEFAULT_BRANCH_UPDATE`).
- Updated dependencies [9ac413b]
- Updated dependencies [2eca82e]
- Updated dependencies [b754a58]
- Updated dependencies [862096d]
- Updated dependencies [03f78be]
  - @craftorio/shared@1.3.1

## 1.3.0

### Minor Changes

- The engine side of the 2026-11-28 roadmap: the memory guard measures right on macOS and is off by default (#128,
  #129); a fork import waits for its clone and says so (#126); the refactor workflow follows the project's way of
  working (#130) and a refactor issue joins the roadmap enabled (#132); the Product Owner's plan keeps only inputs its
  workflow accepts (#133); Git's commit identity is checked before a real run commits (#134); Architecture's Refresh
  pulls main and a refactor finding's run re-analyzes when it ends (#137); a new project's repository lives in repos/
  (#99); a workspaces monorepo or an Electron app is detected as full-stack (#141); a project's repository workflows
  are its defaults (#142); the login shell's PATH is read in a session of its own, so the engine is never stopped by
  the terminal it was started from.

### Patch Changes

- ed1e899: Home follows the owner's redesign. "What needs you" leads, with chips counting what waits and what failed, the robot of
  who asks and one button per row, and it now also lists a PR that needs the owner (Open PRs), a new production error
  (Diagnose) and the day's budget at 80 % or more (Open Usage). The flow reads as the Roadmap's stations, every stage's
  whole name, the running stage in blue and the one to push in amber. Three blocks show only while they have something:
  Now (the project's runs in progress), Roadmap (the current stage as a bar) and Next release (what merged locally, with
  the release checks). "Last watch" (the last run of the Night watch, by day or by night, kept for a week, its figures in
  the interface language) sits beside "Last 24 hours", which replaces "Today" and drops the next roadmap stage. The
  Oracle stays docked, smaller, with a one-line introduction; its field and Send follow the interface language; under
  860 px it goes below Home's content. Nothing in Home has a fixed width any more.
- 0ed6298: The Run screen follows the owner's redesign. Its tab row leads with the run's title, its workflow and Simulated, and a
  live run at a human gate reads "Waiting for you" there, as the run chat and the Roadmap say it. At most two of the run's
  actions show as buttons, the one its state calls for first (Review changes, Resume from step…, Save to issue); the others
  are in the row's ⋮ menu. Under the row, the run's stations as the Roadmap's lanes draw them, and its time and cost. A
  failed run's banner says where it stopped and offers Resume from step… and Ask the supervisor. A gate's answers are cards
  that say what each one does, and the request field of "Ask for changes" opens only when that answer is clicked, with
  Cancel and Send; the developer's check reads in Portuguese (the engine passes a gate field's label_key and
  placeholder_key on). The Workflow panel shows three inputs and folds the others under "Inputs (n)", the sessions' numbers
  fit on one line, and the PR monitor's card is a band across the screen. In the run chat every message sits on the left,
  the orchestrator's plain lines fold into one closed line ("Orchestrator · N events"), a failed run says it once with
  Resume from step… as its button, and the times and the folded summaries meet the contrast and target-size checks.
- Updated dependencies [ed1e899]
- Updated dependencies [11cdea1]
- Updated dependencies [51c59ed]
- Updated dependencies [0ed6298]
  - @craftorio/shared@1.3.0

## 1.2.1

### Patch Changes

- A recovered run keeps its gate wait time: the gate clock is rebuilt from the run's events, so answering a gate the next
  morning no longer trips the run's duration limit (#10). A run started with `scripts/run.js` owns its folder and releases
  it at the end, and resuming never takes over a live run's worktree; resuming an ended run stops its leftover processes (#7).
- Updated dependencies [7e50f86]
  - @craftorio/shared@1.2.1

## 1.2.0

### Minor Changes

- 60fa2c0: A project can start from any folder on this computer (#98). The wizard's folder step reads the folder as soon as it is
  picked and says what it is: a git repository (cloned as before), a git repository without a commit or a plain folder
  (a new repository is created from a copy of its files, with one first commit), or a folder that does not exist or
  cannot be read (Next stays disabled). The first commit leaves out what the folder's `.gitignore` ignores, or the new
  project's `.gitignore` when it has none; a folder over 500 MB is refused with a message. The original folder is never
  changed. New channel `onboarding:inspect-folder`.

### Patch Changes

- d80ca53: Importing a local folder keeps its real remote: a folder with a GitHub or GitLab remote records that remote as the
  project's repository (the push of a run still goes back to the folder), and a folder with no remote gets the local
  backlog, so the backlog refresh works, "Create issue" on a finding files a local issue and step 3 suggests the local
  workflows (#105).
- Updated dependencies [60fa2c0]
- Updated dependencies [d52e778]
  - @craftorio/shared@1.2.0

## 1.1.0

### Minor Changes

- 0575394: Importing a project says what its analyses cost before they run: the Ways of working profile is free only when no
  model is called, its Oracle turn runs with Analyze (never after the clone, after a restart nor after Skip), and the
  review says what each analysis cost and the total.
- 330bddb: Creating a new project asks its kind (Frontend by default, Full-stack or Backend) and saves it on the project. An empty
  project (a README at most) stays undecided instead of backend, a UI file at the repository's root counts, and a run
  whose change has UI files takes the screenshots and the visual review, or says "Screen not reviewed: <reason>".
- 257f920: Runs scan their own commits for secrets with gitleaks before the review, and a release before Ship: a finding goes back
  to the developer, at most twice, then to you. Without gitleaks the run goes on and says that secrets were not scanned.
  Setup and Settings list gitleaks as an optional CLI.
- 0b7fc5f: A run's cost never counts an unknown model as zero: a turn with no price counts the CLI's own figure, every total that
  includes one is marked "≈", and the run list, the Run screen, the roadmap, the header and Usage give one total for the
  same run. Usage also counts the Product Owner's calls.

### Patch Changes

- 8384f4b: A suite step with `coverage: true` measures coverage only when it runs the whole suite: its rounds of selected files
  (affected, failed first, listed) run without it, and the coverage report is the last whole run's.
- 204d3fd: The suite step's affected tests reach the tests that read a file by a name the code cannot know: a template with an
  unknown part (`workflows/${name}.yaml`) names every file it may be, and an unknown last path part after a literal
  folder names that folder's files, so a changed workflow, fragment, i18n catalog or doc selects the tests that read it.
- Updated dependencies [0575394]
- Updated dependencies [330bddb]
- Updated dependencies [257f920]
- Updated dependencies [0b7fc5f]
  - @craftorio/shared@1.1.0

## 1.0.0

The first engine release under the name Craftorio.

- The agents run on the current models: Fable 5.2, Sonnet 5.5 and Haiku 5.5; a run, a roadmap item or a project saved on an earlier model still runs on it.
- Rule checks find the project's own linter and type checker when it has no `check` script, in `fix` and `refactor` too; only what the change added goes back to the developer.
- Rule checks tell an environment failure (dependencies not installed, a command not found) apart from a rule failure: the run stops once at check_environment.
- A project with no remote gets a local backlog (`backlog:create-issue`, `backlog:update-issue`, `backlog:close-issue`, `backlog:file-local`).
- A release run releases one product of a repository that declares several in `.craftorio/project.yaml` (`products`).
- A `check` step can name the folder its command runs in (`dir`).
- The guard for a server left in the foreground stops the right one on Windows and Linux, by its start time (#66).
- The Backlog Refresh finds the repository of a project created from a local folder, before any model call (#63, #65).
