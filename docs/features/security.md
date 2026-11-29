---
order: 172
---

<!-- section:workflows -->
## Security (`workflows/security.yaml`)

Code & Build (#159). A security finding from the Security tab to the merge, proved by the tool that
found it: the run is done when the same tool no longer reports the finding. The Security tab's
**Create issue and prioritize** plans one item per group (the findings one upgrade fixes, e.g. three
CVEs of one package). Above the findings the tab suggests **packages** by rule, no model (#170): the
compatible upgrades of one package manager together, each major upgrade alone, code findings of the
same rule or folder together, each secret alone, a malicious package alone and first. **Create issue
and prioritize the package** files one issue listing every finding and its fix and plans one item;
findings can be unchecked from a package, a package can be made by hand from the list, and a new
finding that fits a package planned and not started joins it (its roadmap item and record; a local
issue's text is written again, a platform issue keeps its text: there is no edit command yet). A
package holds one kind of finding: a malicious package or a secret never shares one. The findings'
data are the run's inputs (`tool`, `kind`, `package`, `fixed_version`, `rule`, `file`, `group`,
`findings`; several packages, rules or files space-separated; a code package's rule + file pairs in
`places`, which the final check matches) and the roadmap row lists the findings.

- **A branch per kind**: `dependency` (an upgrade within the policy, no major, the lock file
  regenerated; skill `dependency-audit-policy`), `code` (the tool's rule hit is the proof, a test
  that exploits it when one can be written), `secret` (replaced by an environment variable or the
  project's secret store) and `malicious` (the package removed, the lock file checked, what its
  install scripts ran reported). The fixer follows the skill `security-fix`.
- **The final check** (`security_rerun`, no agent): the finding's tool runs again on the change,
  with the dependency scanners (npm audit, OSV-Scanner) to catch a new vulnerability an upgrade
  brought. While the finding is still reported the step goes back to the developer, then a gate.
- **A major upgrade**: when only a major fixes it, the run tries it on a branch of its own, runs the
  tests, and stops at a gate with the changelog and the results: take the major, or accept the risk
  with a reason (the finding is marked so).
- **A leaked secret**: a gate with the rotation steps for the owner (revoke and rotate the key), then
  a separate gate proposing to rewrite the history (`git filter-repo`), with its consequences (every
  later commit changes, collaborators re-clone, a force push). Nothing is rewritten or pushed
  without the owner's explicit yes.
- **Models**: Sonnet for dependencies and malicious packages, Opus for code findings, the review on
  Opus (inputs `dependency_model`, `code_model`, `review_model`).
- `mode` works as in Fix (local, remote PR, fork + PR); a public repository's run writes neutral
  commit messages (#158). The run's end suggests a patch release with the fix; the owner decides
  when to publish.
