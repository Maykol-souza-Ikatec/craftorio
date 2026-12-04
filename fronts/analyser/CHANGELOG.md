# @craftorio/front-analyser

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
