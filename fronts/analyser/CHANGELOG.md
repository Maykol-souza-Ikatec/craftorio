# @craftorio/front-analyser

## 1.6.0

### Minor Changes

- a60adf7: A project can keep its SDLC documents in another project's repository (#259): Settings › "Documents live in" names a documents repository and its folder (e.g. `craftorio-docs`, `intents`). The Documents screen lists, edits and accepts there, and write-doc runs work in that repository and merge into its default branch, never pushing it. The writer and the reviewer still read the project, and the plan's issues are still filed in the project's repository. Without the setting, nothing changes: `docs/work` in the project's own repository.

## 1.5.0

No changes in this release.
