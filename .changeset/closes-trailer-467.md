---
"@craftorio/engine": patch
"@craftorio/shared": patch
---

A run's issues (those of the project's repository) now close when its work lands: the local merge adds `Closes #<n>` to the last commit when no commit closes the issue, the PR/MR description gets the line when it is missing, and after `main` is pushed, an issue that is still open is closed with a comment naming the commit (GitHub and GitLab) (#467).
