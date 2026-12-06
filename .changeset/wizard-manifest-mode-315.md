---
"@craftorio/front-build": patch
"@craftorio/shared": patch
---

The new-project wizard's step 3 follows the way of working the repository declares in `.craftorio/project.yaml` (`kinds.feature` / `kinds.fix` `mode`) before the one guessed from the git history, says "from .craftorio/project.yaml" beside it, and shows the manifest's errors when they void it (#315). A repository you can't push to still keeps your fork choice.
