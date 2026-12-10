# @craftorio/front-analyser

## 1.11.1

No changes in this release.

## 1.11.0

No changes in this release.

## 1.10.0

### Minor Changes

- 218712c: Auto-merge per project (#422): turn it on in Project Settings (or `auto_merge` in `.craftorio/project.yaml`) and Craftorio merges a run's PR/MR itself, with the project's merge method, once every required check is green and no review is pending; it never bypasses branch protection, says on the run and the PRs screen why the platform refused, sends a red check back to the CI fix path, and never merges a Fork + PR run.
- 62aeac7: Repository content language (#420): `language: <BCP-47>` in `.craftorio/project.yaml` sets the language Craftorio writes into the repository (issues, PR/MR texts, commit messages, branch names, the documents' English source), whatever the person's interface language; the project page says it and why, and the plan sign-off locks the issues' language on it.

### Patch Changes

- aa38703: Project Settings › Workflows (#433): the Mode tiles of the "Workflow per issue type" table no longer overlap each other or spill their labels over the next tile and "What proves it"; they sit at most two a row (feat's four as a 2×2 grid) and stack one a row in a narrow cell instead of shrinking.
- 48fd4c8: The Feature cards of the new-project wizard's step 3 and of the project's Workflows settings say what the run does: "tests first" (the acceptance tests from the issue before the code) and "code first", with "· with E2E" only when the project has an E2E suite; a project without one gets one Fix card per mode instead of an "…, then E2E" card that runs the same, and its reason line says code first writes the acceptance tests after the code (#316). Saved projects and runs keep their variants.

## 1.9.0

### Minor Changes

- 6507eda: Documents can live only on this machine (#304): Project Settings › Documents and the project wizard offer **Local only**, a git folder in the workspace that is never pushed. The wizard asks where the documents live (this repository, another repository, local only) when a project is created or imported. sdlc-release writes `deploy.md` in the documents' location and moves an initiative to `stage: released` with its version once the release holds its last issue; it pushes the documents repository when the project's documents push is on. A new documents repository is not created by Craftorio yet: the choice is refused with what to do.
- 4a6de3f: Each issue type runs its default workflow (#278): the kinds map covers the 11 types (docs → write-doc, build → deps, test, perf, ci, revert…), picked from the project's choice, then `.craftorio/project.yaml` `kinds`, then the bundled default; a type whose workflow is not installed runs Feature (Fix for revert) and its roadmap item says so; Project Settings lists every type with its workflow, editable. Projects without type labels behave as before.
- 6a100d9: Workflows per issue type (#291): Project Settings › Workflows lists the 11 issue types with their workflow (badged default, adjusted, from the repository or coming soon with the workflow that runs instead), mode and proof, with filters and "Restore defaults"; the project wizard's step 3 shows the same grid pre-filled with the defaults and the analysis's adjustments (with their reason). Each choice is saved as the type's entry in the project's `workflowKinds`, the one the engine runs.

## 1.8.1

No changes in this release.

## 1.8.0

No changes in this release.

## 1.7.0

### Minor Changes

- ba3fdde: Project › Settings is a page of sections (#267): Workflows (the wizard's tiles per kind, the default workflow, the work model and the project's workflows), Workflow parameters (one tab per kind with the inputs the workflow marks `project: true`, each value with its origin and "Reset to default"), Documents, General and Advanced, with one save bar. The project's values are saved in the project record and a run takes them in the order workflow → repository → project → run; its log says which ones it took, and the Start panel opens with them.
- 10aa080: Quality tab (#257): a finding's header shows its file's name with the folder shortened from the left (the full path on hover, `+n` for the other files), and each `path:lines` (and the header's file) opens a shared read-only file view with every range of that file marked, the finding's title, kind and severity beside the code, and a note when the file changed since the analysis or no longer exists. New channel `project:readFile` reads a file inside the project's folder at the analysis's commit.
- 741f727: Security tab (#256): a code or secret finding's `file:line` opens the file read-only in the tab, its lines marked (Semgrep, Trivy and SARIF ranges) and every finding of the file listed, the clicked one focused; a missing file says so and a secret's value stays masked. "Show on the map" still opens the Code tab's City. New channel `projects:read-file` reads a file inside the project's folder only.

## 1.6.0

### Minor Changes

- a60adf7: A project can keep its SDLC documents in another project's repository (#259): Settings › "Documents live in" names a documents repository and its folder (e.g. `craftorio-docs`, `intents`). The Documents screen lists, edits and accepts there, and write-doc runs work in that repository and merge into its default branch, never pushing it. The writer and the reviewer still read the project, and the plan's issues are still filed in the project's repository. Without the setting, nothing changes: `docs/work` in the project's own repository.

## 1.5.0

No changes in this release.
