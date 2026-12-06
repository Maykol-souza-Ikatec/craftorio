---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/ui-kit": minor
"@craftorio/front-build": minor
---

A CI workflow changes the pipeline and the release process through a pull request proven on the platform (#285): the developer edits the pipeline (or applies a release-flow template: milestone, per merge, train, release candidates + stable), validates it locally and lists the secrets you must add, the pull request's checks run in the PR monitor (red goes back with the job log), and you approve a before/after of the release process before the merge. "Change to release candidates" on the Releases screen starts it, and the project's release flow follows once the pull request is merged.
