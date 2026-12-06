---
translation: CHANGELOG.pt-BR.md
---

# Changelog

Every release of the app, newest first. Items link to their SDLC documents; `#123` links to the issue.

## [1.9.0] - 2026-12-06

> Issues now carry a type and a breaking-change flag, each type runs its own workflow, Craftorio understands how your project releases, and documents can live in a separate or local-only repository.

### Added
- Mark any issue as a "Breaking change" (#288): when you create it, or when the Product Owner flags it at triage. The Backlog and roadmap show a breaking badge. The feature, fix, refactor, deps and CI workflows then write migration notes (with deprecations and docs), commit with `!` and a `BREAKING CHANGE:` footer, and always stop at a human gate that shows the notes before merging. The release suggestion becomes a major version.
- A new CI workflow changes your pipeline and release process through a pull request that is proven on the platform (#285). The developer edits the pipeline (or applies a release-flow template: milestone, per merge, train, release candidates + stable), validates it locally and lists the secrets you need to add. The pull request's checks run in the PR monitor, and red results go back with the job log. You approve a before/after of the release process before the merge. "Change to release candidates" on the Releases screen starts it, and the project's release flow updates once the pull request is merged.
- Documents can now live only on this machine (#304). Project Settings › Documents and the project wizard offer **Local only**: a git folder in the workspace that is never pushed. The wizard asks where the documents live (this repository, another repository or local only) when you create or import a project. sdlc-release writes `deploy.md` in the documents' location, and moves an initiative to `stage: released` with its version once the release holds its last issue. It pushes the documents repository when the project's documents push is on. Craftorio does not create a new documents repository yet: that choice is refused, with what to do instead.
- Issues carry their intent (#277). A `type:<t>` label (feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert) is picked in New issue (with a suggestion from the title), proposed with its reason by the Product Owner at triage (you confirm or change it on the draft before Create), and picked on an Inbox card (its issues are filed with it). It is created on GitHub when missing as the issue is filed, and read from the legacy `bug` / `enhancement` labels and GitHub's native issue type. It shows as a chip on Backlog rows, roadmap items and the issue's detail.
- Each issue type runs its default workflow (#278). The map covers the 11 types (docs → write-doc, build → deps, test, perf, ci, revert…), taken from the project's choice, then `kinds` in `.craftorio/project.yaml`, then the bundled default. If a type's workflow is not installed, the issue runs Feature (Fix for revert) and its roadmap item says so. Project Settings lists every type with its workflow, and you can edit it. Projects without type labels behave as before.
- Craftorio reads how an imported project releases (#286): its tags, CI release jobs, changesets, semantic-release or release-please, changelog and checksums. The import sets the project's release flow from what it finds, and the wizard's analysis step shows the process found (still editable). The Releases screen's "Release process" card lists gaps and risks (no tag-triggered build, no changelog, versions out of sync, release candidates published as latest), each with Apply, which files the suggested change as a ci issue. Nothing changes until you apply, and it works offline from the files.
- Choose a workflow per issue type (#291). Project Settings › Workflows lists the 11 issue types with their workflow (badged default, adjusted, from the repository, or coming soon with the workflow that runs instead), mode and proof, with filters and "Restore defaults". Step 3 of the project wizard shows the same grid, pre-filled with the defaults and the analysis's adjustments (with their reason). Each choice is saved as the type's entry in the project's `workflowKinds`, which is what the engine runs.
- The Workflows screen groups workflows by intent (#289). Code & Build comes first, with one card per issue type (its workflow, what it proves, steps, mode, Default / Adjusted), the filters All / Adjusted / Not installed and an "Import a workflow" card. Ship & Maintain follows (release, security, test backfill, sync fork), then Planning & Design beside Monitor & Improve. The AI Arena stays in the sidebar only.

### Changed
- The perf workflow measures before and after, and gates on the target (#281).
- The build/deps workflow updates a dependency or tool and proves it on every platform (#284).
- The revert workflow undoes a merged change, proves the regression is gone and reopens the issue (#287).
- Runs record their work in the project's documents repository, and a project setting lets the app push it (#290).
- Documents in a separate repository (phase 4): `docs/work` and the old portal are removed from the product repository (#305).
- The documents' location is stored in `.craftorio/project.yaml`, and the Documents screen offers to add a missing documents repository (#308).

### Fixed
- The Product Owner's recommendation names Test backfill by its own title again, instead of "Test, backfill" (a variant of the bundled Test workflow) (#286).
- Releases now read the intent (#280). The suggested version comes from the issues' types and the commits' prefixes since the last release (breaking → major, feat → minor, fix/perf → patch, others no bump), and the reason names the issues that decided it. Changesets still win, with a mismatch pointed out. Release notes group by type (Breaking changes, Features, Fixes, Performance, Other) in en and pt-BR, so work merged without a changeset still reaches them.
- Terminals (#275): a live, CLI or resumed-CLI terminal with no session id, and a log terminal with no log path, are now refused with an error naming what is missing, instead of building a lookup or a path from `undefined`. The terminal buttons show an inline message without asking the engine. The test whisper stand-in no longer writes `undefined.txt` in the current folder when a bare `node --test` runs it without arguments.

## [1.8.1] - 2026-12-04

> The Releases screen now warns you when your local main is behind origin, so you don't run release checks on outdated code.

### Fixed
- Releases (#270): the screen now checks origin automatically (at most every 5 minutes). If your local main is behind, "Ready to ship?" tells you and keeps Run checks disabled until you update it.

## [1.8.0] - 2026-12-04

> A redesigned Runs screen with a live board of what's running, what needs you and what finished, plus a Releases screen that now follows the release run.

### Added
- Runs: Workflows › Runs has been redesigned. At the top, indicators show the runs going on and the agents working, what is waiting for you and since when, the last 24 hours against the 24 hours before, today's spend and its cost per run, and the period's average duration and rounds. Below them, "Needs you" lists open gates, paused runs and failures nobody resumed. Status chips, workflow, origin (manual, roadmap stage, pipeline, child run) and period filters, Simulated and the search narrow the list. In progress shows one lane per workflow, with the Roadmap's stations as columns, each run's station pill and its estimated progress. Finished groups the runs by day in your time zone, with their stations, duration against the workflow's usual time, cost and result (PR merged or open, merged locally, child runs delivered). A parent's child runs appear under it. Click a run to see its steps on the right (who worked there, time, cost, rounds and the failed tests). Its card opens under it, with Resume from step…, Send to supervisor, Open run, its sessions with their terminals, its Artifacts and its Repository. Projects › Project keeps its run list.

### Fixed
- Releases (#270): when there is no commit since the last release's tag and no issue, the screen now says "Nothing to release since vX". Its Run checks and Regenerate buttons are turned off, and the screen says why.
- Releases (#270): the steps bar now follows the release run. It shows Checks while the run is going, Ship at its Ship gate, and a link to the run on the current step. "Ready to ship?" follows the run too: it lists the suites one by one with their counts and shows the notes the run wrote. It turns green at the Ship gate. `releases:list` now reports which gate the run is waiting at (`gate`) and where its notes and suites stand (`steps`).

## [1.7.0] - 2026-12-04

> A redesigned Releases screen, a Project Settings page organized in sections, and read-only file views in the Quality and Security tabs.

### Added
- Documents editor (#263): the toolbar now highlights one primary action that fits the document's state. You can accept a draft or proposed document from the screen when no run is writing it (Accept intent / Sign off spec / Accept plan). It asks for confirmation and makes one local commit, and nothing is pushed. While a run is editing, the action is Send to review. At the run's approval it is the sign-off's Accept. An accepted document offers the next stage (Write the spec / Write the plan / Create the issues). A disabled action explains why in its tooltip, and the last stage says it is the last. Opening a draft intent no longer starts its writer.
- Project › Settings is now a page of sections (#267): Workflows (the wizard's tiles per kind, the default workflow, the work model and the project's workflows), Workflow parameters (one tab per kind, with the inputs the workflow marks `project: true`, each showing its origin and "Reset to default"), Documents, General and Advanced, with a single save bar. The project's values are saved in the project record. A run takes values in the order workflow → repository → project → run, its log says which ones it used, and the Start panel opens with them.
- Quality tab (#257): a finding's header shows its file name with the folder shortened from the left (the full path on hover, `+n` for other files). Each `path:lines`, and the header's file, opens a shared read-only file view. The view marks every range of that file and shows the finding's title, kind and severity beside the code. It adds a note when the file changed since the analysis or no longer exists. The new channel `project:readFile` reads a file inside the project's folder at the analysis's commit.
- Releases (#270): the Releases screen is redesigned, and its data comes from the engine's new `releases:overview`. At the top are indicators (time since the last release, what waits for the next ship, its cost, the last release's tests, the time between releases) and the steps of a release in the project's release flow. The next release follows that flow: the roadmap's release and its progress, every merge, release train, or RC → stable. The version comes from the roadmap's name or the issues' labels, and "Why vX?" names the issues that decided it. The last releases and "Suggest version" sit above it. Issues show kind, area, weight and run cost. The notes have Preview / Edit / Regenerate, and Regenerate asks first if you edited them. "Ready to ship?" sits beside "Run the release checks". Release candidates show in every flow, each with Hold and Promote to stable. Shipped releases form a timeline with kinds, areas, tests and buttons for their issues, notes, run summary and map. A release from another product says which one. A compare page takes any two releases, or a release and the next. Developer mode alone keeps the flow switcher and a mock to preview every flow. Anything the engine does not keep yet (the train's schedule, #269; a release per merge) says so.
- A release block created from a release run with no entry (failed or held) can now be removed from the roadmap (#253). Its ⋮ menu offers "Remove from the roadmap". `roadmap:remove-release` also takes a `version` (`removeRoadmapRelease(projectId, releaseId, version)`), hides that version (`removedReleases`) and records the edit for Undo. It refuses while the run is going or when the Roadmap draws no such release. Any new release run of that version (started or resumed) shows it again.
- Security tab (#256): a code or secret finding's `file:line` opens the file read-only in the tab. Its lines are marked (Semgrep, Trivy and SARIF ranges), every finding of the file is listed and the clicked one is focused. A missing file says so, and a secret's value stays masked. "Show on the map" still opens the Code tab's City. The new channel `projects:read-file` reads a file inside the project's folder only.

### Changed
- Security tab: a package lists its first findings with 'Ver mais', and code findings always show their file (#255).
- Documents editor: the stage steps keep a fixed size, and the current one no longer expands (#261).

### Fixed
- Documents editor (#264): the folder under the title and the Product Owner's "Create the epic and one issue per phase" request now name the documents' real folder (`intents/<item>/` when the project keeps them in another repository, #259). A status no longer shows its front matter's inline comment (`proposed # note` reads `proposed`) in the editor, the list or the Intents tab.
- Mockups editor, Interact mode: a screen now behaves as a page inside itself. An in-page link (#id), a label, a radio, a checkbox or a <summary> keeps its own click, so CSS-only tabs and sections work. A link to another screen still follows its flow, and a link elsewhere stays blocked.

## [1.6.0] - 2026-12-03

> Projects can now keep their SDLC documents in a separate documents repository.

### Added
- A project can now keep its documents in another project's repository (#259). In Settings › "Documents live in", choose the documents repository and its folder (e.g. `craftorio-docs`, `intents`). The Documents screen then lists, edits and accepts documents there. write-doc runs work in that repository and merge into its default branch, without pushing it. The writer and the reviewer still read your project, and the issues from the plan are still filed in the project's repository. If you don't set this up, nothing changes: documents stay in `docs/work` in the project's own repository.

## [1.5.0] - 2026-12-03

> The PRs screen now works like GitHub on GitHub and GitLab, with reviews, checks and fix runs. Releases write their own notes, and mockups, security and roadmap get many improvements.

### Added
- A development run's E2E step now runs the smoke set, the issue's scenarios and the suites of the screens it changed (#218). `@slow` and `@webgl` scenarios are skipped by default, and the release runs every lane.
- The E2E test writer now extends a screen's existing scenarios instead of creating a feature file per issue, and adds a new scenario only for a new path (#219). Each suite has a budget of scenarios and steps that `npm run check` enforces.
- The PRs screen now works on GitLab projects (#230). It covers merge requests by state with counts, and the detail with its run, timeline, changes, commits and discussions. You can reply, resolve, comment and approve, publish a review draft, and merge or close. The MR's pipeline jobs appear as its checks, with failed-job logs, Rerun and "Open a fix run". Where GitLab has no equivalent, such as "request changes", the screen says so instead of faking it.
- Mockups: you can choose the designer's provider and model (#194). The default is Claude + Fable 5.2, Grok Build is available, the choice is recorded on the screen, and the estimate prices the chosen model.
- Mockups now work with a remote engine (#195). The Kit samples and the editor canvas load in a browser and in the desktop app attached to a remote engine. The desktop app opens its own editor window on the engine, and a browser opens the editor inside the page.
- The PRs screen shows a pull request's checks (#229). Each check has its status, duration and a link to the platform, and a failed check shows its last log lines. You can use Rerun or, on an open pull request no run opened, "Open a fix run" (never merged by itself, and refused on a fork's pull request).
- The PRs screen shows any pull request's detail from the platform (#226). It covers the description, labels and reviewers, the run that opened it with its gates and fix rounds, and one timeline of the run's and the PR's events. It also says why a PR that cannot be read is not shown.
- The PRs screen shows a pull request's Files changed and Commits (#227). Each file has its status, +/- and a diff with line numbers, and commits show author, age and CI. There is a "Since my review" toggle and "viewed" marks kept per PR and file.
- The PRs screen shows every review thread, the reviews and the PR's diff, and lets you act on them (#228). You can reply to and resolve threads, and comment on diff lines into a review draft. You can publish the draft on GitHub as one review (comment, approve or request changes) or send its comments to the run's agents as a fix round. A refused action says why, and nothing is posted twice.
- The PRs screen lists open, merged and closed pull requests from the platform (#225). It has counts per state, filters (author, from a run, CI, review, search) and paging, and it shows the platform's rate limit errors.
- The PRs screen is now the GitHub-like experience for everyone (#231): no Preview tab and no sample data. The selected PR offers Merge, Merge ignoring protection and Close, and a run's PR card has "Open in PRs".
- A release run now writes its release notes (#224). After the version, a `## [x.y.z] - date` section (Added / Changed / Fixed) goes to the product's changelogs, built from the changesets and the issues merged since the last tag, and the Ship gate shows it.

### Changed
- In simulation, a project with no remote now reaches a first local issue (#38).
- Costs are shown in tokens by default, with a setting to show dollars instead (#143).
- A run's context limit now follows its issue's complexity instead of a fixed 40M (#147).
- Security tab, phase 2: adds Semgrep, Trivy, zizmor and Electronegativity (#155).
- "Create issue and prioritize" now goes through the Product Owner, who groups and places the prioritized issues (#161).
- Runs now guard new dependencies: no install scripts by default, packages checked for malicious or suspicious content, and a gate for a new direct dependency (#166).
- Roadmap row: a station the run skips or that does not apply now looks unfinished, and its hover card no longer says so (#168).
- A work item's folder now starts with its creation date (YYYY-MM-DD-name), and existing ones are renamed (#182).
- In a repository with no CI on pull requests, Remote runs no longer wait 10 minutes for checks that never come (#184).
- A Security run's findings list is collapsed on the roadmap row, with Show more (#187).
- Mockups show a large loader while the kit's components are mapped, instead of "Kit ready" (#189).
- A new mockup shows a loader until the designer's first version, instead of a placeholder (#192).
- Security tab: one-click install of OSV-Scanner and gitleaks on Linux, from the verified release binary (#196).
- You can sync a fork with the original from the Projects screen, using a workflow that merges upstream and lets the developer resolve conflicts (#197).
- Clone and fork remotes now use SSH first and HTTPS only when SSH fails, and projects whose origin cannot push are repaired (#198).
- Sidebar run list: a retried item shows as one card with its attempt, not two identical runs (#199).
- Rust runs now reuse compilation, with a shared Cargo target (or sccache) per project and affected crates tested first (#200).
- The app offers to install lizard when the quality facts leave code files unmeasured, with one-click install (and Python if missing) (#202).
- The code reviewer now includes a security review, with our own skill mixing OWASP, STRIDE and false-positive filtering, and only critical findings block (#203).
- The run chat no longer flickers while a run is live (#206).
- Local issues no longer collide with later platform numbers, so the roadmap no longer resolves a GitHub issue to a private local one (#207).
- A Security run whose finding is already fixed on main no longer waits forever for a pull request that cannot exist (#208).
- The roadmap no longer shows round 3 for a run in its second round (#209).
- A release block on the roadmap now has a ⋮ menu with Remove from the roadmap, like the stages (#210).
- Roadmap station pill: the track line no longer draws over "Esperando você" (#213).
- Night watch menu item: the badge's moon and count now stack on two lines (#214).
- Developer mode is now Simulation mode, and a new Developer mode shows the lab screens (#215).
- E2E feature files now live in a folder per screen suite, tagged @screen-<name> (#217).
- The scenarios of the 19 smaller E2E suites are merged into journeys per screen (#220).
- The five large E2E suites are merged into journeys in sub-suites (#221).
- A new exploratory E2E suite walks the onboarding paths, at release only (#222).
- The E2E suite was measured again after the merges, with none left in quarantine (#223).
- UI changes with no visible effect now skip the screens return (#237).

### Fixed
- Backlog: "Show on the map" in an issue's ⋯ menu now closes the menu, so it no longer stays open over the next issue's row once the city modal closes.
- Develop's request budget now follows the issue's complexity (#236). In tests-first workflows, develop's first visit gets 60 model requests at complexity 3 and above (unknown counts as 3) and 40 below 3, and fix rounds keep 40.

## [1.4.0] - 2026-11-29

> A Security tab with its own workflow, a Product Owner that reorganizes the roadmap, and installs from source that follow the releases. The app's number jumps to the engine's (1.4.0); from here each keeps its own.

### Added
- **Security tab** on the Project screen: npm audit, OSV-Scanner, gitleaks on the whole history and the platform's alerts as one list of findings, deduplicated, with their state (new, known, fixed, risk accepted) (#154).
- **Fix packages**: the tab groups findings by rule (the compatible upgrades together, each major upgrade alone, code findings by area, each secret alone, malicious packages first); a package becomes one issue and one run (#170).
- **Security workflow**: fixes a package and proves it with the same tools; a major upgrade is tried on its own branch and shown at a gate, and once taken it is not asked again; a leaked secret is removed and its rotation and history rewrite stop at gates (#159, #167).
- **The Product Owner reorganizes the planned roadmap**: merges, moves and reorders planned items, with before and after and Undo (#160).
- **A new release is announced** to an install on the `stable` branch, with "Update now" (#171).

### Changed
- **Install from source clones the `stable` branch**, which follows the latest release; `main` is the work in progress.
- A security finding of a public repository is filed privately, and its runs write neutral commit messages (#158).
- The Security tab updates main before a scan, and a tool behind the remote reads as stale (#169).
- The Product Owner sizes an unlabeled issue by its own estimate, labels it, and its warnings never block (#162).
- Runs pause at 60M tokens of context by default, not 40M.
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- The Security workflow reads in the interface language (#165).
- Tests that failed only on the CI runners (Linux, macOS and Windows).

## [1.2.0] - 2026-11-29

> Redesigned Run, Home, Project and PR screens, a live terminal for a new project's analysis, a project's own workflows as its defaults, and the problems found testing on macOS.

### Added
- **The wizard's analysis shows a live terminal** of what it runs, with each phase's time and cost (#140).
- **A project whose repository has its own workflows uses them**; the wizard asks the app's choice only when it has none (#142).
- The Roadmap stage's menu opens the stage's run from its first entry, and a disabled stage turns on from its badge (#136, #131).
- Architecture's Refresh pulls main first, and a refactor finding's run re-analyzes when it ends (#137).
- The Setup and a real run's start warn when Git has no commit identity (#134).

### Changed
- **New Run screen**: one header for Details, gate answers as cards, a lighter chat.
- **New Home**: what needs you first, the flow as stations, the last watch beside the last 24 hours.
- **New Project screen tabs**: Summary, Runs, Code, Quality, Reports and Settings; a report opens full screen (#139).
- **New PR card** in the Roadmap item, the run and the PRs screen: a result band, its checks as tiles, merge in the card.
- A refactor issue joins the roadmap enabled, and the refactor workflow follows the project's way of working (#132, #130).
- The memory guard is off by default (#129).
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- macOS: the memory guard measures right (#128), the app is named Craftorio in the Dock and the menu (#135), a fork import says it waits for its clone (#126), and the wizard's step 3 has its back arrow (#127).
- A workspaces monorepo or an Electron app is detected as full-stack, not frontend (#141).
- The Product Owner's plan keeps only inputs its workflow accepts, so the roadmap no longer pauses on one (#133).
- The Roadmap's stage menu opens whole inside the window (#131); English left in pt-BR (#121); the wizard and Setup details (#122).
- Rust failures already on the base are filed as red on the base (#120); a new project's repository lives in repos/ (#99).
- The engine is never stopped by the terminal it was started from (the login shell's PATH is read in a session of its own).

## [1.1.1] - 2026-11-28

> A lighter Roadmap, runs that survive a recovery, and the Docs screen offering only what an item still needs.

### Changed
- **The Roadmap draws a stage's items as lanes**: one group per workflow, its stations as columns named once, and one row per run with its status, your actions, a glyph per station and its progress (cost, time); a row opens for the numbers, the summary and the item's actions. The head is lighter: the state pill says the state, and the numbers show what is left first.

### Fixed
- A recovered run keeps its gate wait time, so answering a gate the next morning no longer trips the run's duration limit (#10).
- A run started from the command line owns its folder: the app never resumes it while it still runs, and resuming an ended run stops its leftover processes (#7).
- The Docs screen offers no second epic or plan for an item that already has its issue, and a done item looks done (#12).

## [1.1.0] - 2026-11-27

> Codex as the orchestrator AI, a project from any folder, a new Setup and wizard, and the bugs of the exploratory tests.

### Added
- **Choose the orchestrator AI in the Setup**: Claude Code or Codex. The default workflows use that provider's models, and Codex falls back to the models your account offers, saying which (#97, #111).
- A project can start from any folder on this computer: a plain folder or a repository without commits becomes a new repository from a copy of its files, the original untouched (#98).
- The Product Owner treats public issues as data: the author is marked, injection is filtered, and nothing runs before the owner approves (#90).

### Changed
- **New layout for the first-run Setup and the new-project wizard**: tools as cards, the source as three cards, one thing at a time on step 3 (#100).
- The Supervisor answers a gate alone only with a safe answer; any answer that would merge opens the gate for you, and a gate it crossed is shown on the run (#124).
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- A Codex developer commits in the run's worktree, and a step that leaves no commit fails at once, with its cause (#116).
- A Codex run's screens: unknown cost instead of $0.00, skipped checks read "Skipped", the CLI and model as the step's tag, pt-BR texts (#117).
- Importing a local folder keeps its real remote, or gets the local backlog when it has none (#105); changing the workspace folder refuses a folder with another project's files (#106).
- A wrong repository URL says why in the interface language and leaves no broken project (#107); a new project's name says when it is empty and shows the folder it really gets (#108).
- The wizard: a refused analysis no longer hangs on the analyzing screen, the review no longer claims the map is running, and a URL pasted in the filter finds its repository (#101, #102, #103).
- The base check reads cargo test: failures already on the base are not counted as the change's (#109).
- English texts left in the pt-BR interface, and the Product Owner's input values in pt-BR (#110, #95).
- The E2E step selects exactly the issue's scenarios (#93); the Oracle chat has its fallback model (#77).
- The app window shows the Craftorio icon when run from source.

## [1.0.1] - 2026-11-26

> Fixes from the first real use of 1.0.0: importing and starting a project, the first run, pt-BR, and runs that stopped where nothing was wrong.

### Added
- Runs scan their own commits for secrets (gitleaks) before the review; a finding goes back to the developer (#49).
- The rule check finds the project's own linter and type checker, in fix and refactor too (#50), and covers Rust with cargo clippy (#82).
- A new project's first screen gets screenshots and the visual review (#57).
- Importing a project says what its analyses cost before they run (#74), and a run whose cost is unknown says so (#72).

### Changed
- **The base check is off by default**: whoever wants it turns it on in Settings › Execution (#85).
- The Night watch retries a failed item by default and skips one only when Skip is on (#87).
- A project with no test runner is told so up front, instead of stopping at test_failed (#81).
- The build blocks only on vulnerabilities the change brings; one already on the base is reported, never fixed on the side, and a fix never upgrades a major version.
- In a user's project the UI reviewer follows the project's own conventions, never this app's house rules.
- The app has a new logo.
- **Accept your repository workflows again**: the hero workflows changed.

### Fixed
- An imported repository can push: its clone uses a protocol that works (#79); a local-path import keeps the repository's name, and a docs-only repository is not detected as Backend (#84).
- A project's UI folders come from its files: no run gets this app's `src/renderer/` default (#80).
- The base check no longer files cancelled or timed-out tests as red on the base (#78).
- A Node project whose .gitignore has `node_modules/` no longer stops at the test step's gate on every round.
- A test script that compiles first (`tsc && node --test dist`) runs the whole suite, never the TypeScript sources alone.
- The suite's test:affected round keeps every workspace's report (#91).
- The onboarding, the refactor workflow, the sidebar's waiting run and the first run read in pt-BR (#37, #40, #41, #70, #83).
- The logo and the Findings capture work in a browser tab on the engine server.

## [1.0.0] - 2026-11-25

> The first release under the name Craftorio. Versions start again; the releases below are of the Multiagent Orchestrator, the same app.

### Added
- **Craftorio**: the new name of the app, its packages and its variables. What an older install left (workspace, settings, account) is still found.
- **Install from one prompt**: an AI session installs the app and the workspace, from [INSTALL.md](INSTALL.md) (#44).
- **The Oracle in the workspace**: a Claude Code or Codex session opened in the workspace folder manages the app, through its control channel (#32, #42, #43).
- A project with no remote gets a local backlog (#25, #35).
- A release run chooses its product, the app or the engine (#46).
- First project onboarding, written as AI-native SDLC documents ([first-project-onboarding](docs/work/2026-10-31-first-project-onboarding/)).

### Changed
- The app and the engine are released apart, from one repository with Turborepo and Changesets.
- The agents run on the current models: Fable 5.2, Sonnet 5.5 and Haiku 5.5 (#56).
- A run that opens a pull request waits in a PR monitor instead of an Approve step.
- The first start after the rename uses this computer's engine, even when the old install was a client of a remote one; its address and token stay saved, and Settings › Execution › Engine switches back (#64).
- **Accept your repository workflows again**: a changed copy must be accepted on the Workflows screen.
- The onboarding, the first issue and the roadmap speak pt-BR (#23, #28, #36).

### Fixed
- Run agents on Claude load the repository's CLAUDE.md / AGENTS.md again (#45).
- A missing dependency in a first run stops once at a gate instead of sending the developer back (#30).
- A simulated run shows no spend (#31).
- The Product Owner drawer does not carry another project's unsent text (#26); Start opens on the project's default workflow (#27).
- Backlog Refresh works on a project created from a local folder: it finds the GitHub or GitLab repository behind the folder, and stops before any model call when there is none (#63, #65).
- The guard for a server left in the foreground stops the right one on Windows and Linux, by its start time, never the one the agent started in the background (#66).

## [1.4.0] - 2026-10-26

> Release candidates before every stable, and the app split into an engine package and modular fronts.

### Added
- Releases as release candidates and stable: one rc per push, and a person promotes the stable.
- The engine discovers channels and areas from the installed fronts (#591).

### Changed
- npm workspaces: `packages/engine`, `packages/shared` and `packages/ui-kit`; the screens move to the build, plan, analyser and ai fronts (#563, #580–#596).
- Electron 45, three 0.186 and Playwright 1.64.

### Fixed
- Simulations use Chromium's mock keychain: no macOS keychain dialog in the smoke test, screenshots or E2E (#584).

## [1.3.0] - 2026-10-23

> The app speaks your language, learns how your project works, and can run on another computer.

### Added
- Interface language: every screen translated, and agents write in the chosen language (#330).
- Ways of working: an analysis seed reads the repository and composes the workflows (#487).
- Repository workflows: `.multiagent/project.yaml`, accepted per commit (#485).
- Remote engine: the desktop app as a window onto an engine on another computer (#420).
- A live terminal on deterministic steps: follow a suite, E2E or screenshots step as it runs (#465).
- The roadmap bar shows what the planned roadmap costs and how long it takes, per release (#421).

### Fixed
- The roadmap no longer refetches the whole backlog on every run event (#491).
- A repository copy of a workflow no longer shadows the owner's edited copy (#554).

### Security
- Open-source readiness checklist and security review (#484).

## [1.1.2] - 2026-10-13

### Changed
- Type checking with `checkJs` and JSDoc types, file by file, with a ratchet (#346).
- Simulation as injected machine adapters instead of mock branches in the engine (#353).

## [1.1.1] - 2026-10-13

### Added
- Contract tests over HTTP against any engine URL, and a version handshake (#339).
- The session tail and control client as Rust binaries: the packaged app needs no Node (#342).

## [1.1.0] - 2026-10-12

> Watch a workflow run as a 3D floor.

### Added
- Run 3D view: a workflow run as a floor of steps and agents, live and in replay, dark or light.
- A review step writes the release summary shown at the Ship gate (#290).

## [orchestrator-1.0.0] - 2026-10-05

> The first stable release.

### Added
- Multi-agent workflows in YAML, run by Claude Code, Codex CLI and Grok Build as headless agents.
- A deterministic engine, with an AI supervisor called when a step fails.
- Human approval gates that no automation crosses.
- The roadmap with cut lines, and the release workflow with a human-only Ship gate (#260).
- Windows, macOS and Linux builds.
