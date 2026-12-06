---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/contract": minor
"@craftorio/front-build": minor
"@craftorio/front-analyser": minor
---

Documents can live only on this machine (#304): Project Settings › Documents and the project wizard offer **Local only**, a git folder in the workspace that is never pushed. The wizard asks where the documents live (this repository, another repository, local only) when a project is created or imported. sdlc-release writes `deploy.md` in the documents' location and moves an initiative to `stage: released` with its version once the release holds its last issue; it pushes the documents repository when the project's documents push is on. A new documents repository is not created by Craftorio yet: the choice is refused with what to do.
