---
"@craftorio/engine": patch
"@craftorio/shared": patch
---

A base branch that exists only on origin works (#394, #395): a local workflow such as Test creates the local branch from origin/<base> and starts there (a base found nowhere stops the run before its first agent, naming the branch), the local merge gate says when Approve cannot pass until the base exists, and the dependency check compares with the base the run started from instead of listing the whole lockfile as added.
