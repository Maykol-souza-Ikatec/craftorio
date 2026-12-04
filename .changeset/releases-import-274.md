---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/shared": patch
---

Releases (#274): the Releases screen shows a project's existing release history, not only what Craftorio shipped. The release tags of the project's folder (per product by `tag_prefix`, #46) are merged by tag with Craftorio's history, enriched with the GitHub/GitLab releases (name, date, notes, pre-release, link) when the platform answers, and the tags alone when it does not. An imported release says so and shows "—" for runs, cost and tests. The newest release by semver, imported or not, is the last release: "since the last release", the suggested version and "nothing to release" follow it. A fork lists its upstream's releases, read only, with no release run, and each release shows the owner's merged PRs it shipped. A release run for a version whose tag already exists is refused before it starts. `releases:overview` takes `refresh` (the Refresh button), and the screen shows a long history one page at a time. Nothing imported is written into the Craftorio history.
