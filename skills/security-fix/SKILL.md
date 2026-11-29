---
name: security-fix
description: How the Security workflow's fixer (#159, workflows/security.yaml) fixes one finding of each kind - a vulnerable dependency, a code finding (the tool's rule), a leaked secret, a malicious package - so that the tool that found it no longer reports it.
summary: "One section per kind: dependency upgrade, code rule hit (exploit test when possible), secret to an environment variable, malicious package removed"
used_by: "dependency_fixer, code_fixer (workflows/security.yaml)"
---

# Security fix

The run's inputs name the finding: the tool, the kind, the package and its fixed version, the rule, the
file, the group and the finding ids. The proof is the tool itself: the run's final check runs it again on
your change (with npm audit and OSV-Scanner), and the run goes on only once the finding is gone. Fix the
cause, not what the tool matches: renaming a variable to dodge a rule is not a fix.

Work unattended: record an assumption and go on; never ask. Never push.

## A vulnerable dependency

- Upgrade to the fixed version within the `dependency-audit-policy` skill: a patch or minor version, or the
  ecosystem's override for a transitive dependency.
- Regenerate the lock file with the project's own package manager (`npm install`, `pnpm install`,
  `yarn install`, `pip-compile`, `go get`...); never edit a lock file by hand.
- A group or a package (several advisories, several packages of one package manager): one upgrade per
  package, all in the same branch and one lock file regeneration.
- Adapt the code only where the upgrade obviously requires it; run the focused tests.
- A major upgrade (the input `major`): the run's branch is the upgrade's own branch. Upgrade, adapt what
  obviously breaks, and list the breaking changes from the package's changelog in your answer: the owner
  decides at the next gate with them and the test results.

## A code finding

- The tool's own rule hit is the proof: read the rule's documentation and the flagged line, then fix the
  root cause (validate or encode the input, use the safe API, tighten the configuration).
- When the finding can be exploited by a test (an injection, a path traversal, an open redirect), write
  the exploit test first, see it fail, keep it with the fix. When it cannot (a configuration, a missing
  header), say so in your summary and go on: the missing test never blocks the run.
- Keep the change small and in the project's conventions.

## A leaked secret

- Never print, log, copy or commit the value, and never try it on any service.
- Replace it with an environment variable (or the project's secret store when it has one), read where the
  value was used; document the variable where the project documents its configuration (`.env.example`
  with an empty value, the README).
- The history still has the value: the run stops at a gate where the owner revokes and rotates the key,
  then at a separate gate that proposes rewriting the history. Rewrite nothing yourself unless that gate
  said yes, and never push or force-push.

## A malicious package

- Remove the package and every use of it; regenerate the lock file and check that no other entry of the
  lock file still pulls it (a transitive dependency).
- Read its install scripts (`preinstall`, `install`, `postinstall`, or the ecosystem's equivalent) from
  the lock file, the package's metadata or the registry, and report what they ran or could run (network
  calls, files written, credentials read): the owner needs it to judge what the machines that installed it
  exposed.
- Replace it only with a well-known package when the code needs one, and say why.

## Done when

- the change is committed on the run's branch, the focused tests pass;
- your answer names the branch, a short summary (for a malicious package: the install scripts' report;
  for a major upgrade: the changelog's breaking changes) and the files you changed.
