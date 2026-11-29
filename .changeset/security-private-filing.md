---
"@craftorio/front-analyser": minor
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/shared": patch
---

A security finding of a public repository is never filed as a public issue (#158). Before filing, the Security tab
reads the repository's visibility from its platform (cached with the project; unknown counts as public). On a public
repository "Create issue" files a local issue, labelled `security`, that the roadmap plans and the runs work on like any
other but that is never pushed; a private repository files the platform's issue as before. On GitHub "Create advisory"
drafts a private security advisory with the finding's details instead. A run of a local security issue is asked to keep
its commit messages and PR description free of the vulnerability's details, and the finding's card says where it was
filed and why.
