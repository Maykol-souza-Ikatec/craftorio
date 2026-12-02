---
"@craftorio/engine": minor
"@craftorio/desktop": minor
---

A release run writes its release notes (#224): after the version, a `## [x.y.z] - date` section (Added / Changed / Fixed, `#n` per item) goes to the product's changelogs (`CHANGELOG.md` and `CHANGELOG.pt-BR.md` for the app, `packages/engine/CHANGELOG.md` for the engine), from the changesets and the issues merged since its last tag, and the Ship gate shows it.
