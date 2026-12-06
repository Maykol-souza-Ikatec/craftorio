---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/front-build": minor
---

Craftorio reads how an imported project releases (#286): its tags, CI release jobs, changesets, semantic-release or release-please, changelog and checksums. The import sets the project's release flow from it, the wizard's analysis step shows the process found (still editable), and the Releases screen's "Release process" card lists the gaps and risks (no tag-triggered build, no changelog, versions out of sync, release candidates published as latest), each with Apply, which files the suggested change as a ci issue. Nothing changes until you apply, and it works offline from the files.
