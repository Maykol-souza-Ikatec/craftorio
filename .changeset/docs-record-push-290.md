---
"@craftorio/engine": minor
---

Runs record their work in the project's documents repository (#290): with the documents in another project's repository, sdlc-record writes the Progress row, the evidence row and the screenshots under `<docs repo>/<folder>/<item>/`, finds the item by the run's issue (`issues:` in its front matter) and moves the intent to `stage: building`. Project Settings › Documents › "Commit and push automatically" (off by default, only for an external documents repository) lets the app push that repository's base after the merge, never forced, after a content check (no home-folder path, no Windows user path, no token); a failed push keeps the commit local and says why. The product repository is never pushed.
