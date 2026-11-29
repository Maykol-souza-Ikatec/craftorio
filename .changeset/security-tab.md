---
"@craftorio/front-analyser": minor
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/shared": patch
---

A project's page gets a Security tab, between Quality and Reports (#154, phase 1 of #153). It runs security tools on
the project, free and without AI: npm audit (pnpm audit with a pnpm lock), OSV-Scanner, gitleaks on the whole git
history and GitHub's alerts (Dependabot, code scanning, secret scanning). The tools that fit the project are picked from
its files, each with its state (not installed, with Install behind the run-command confirmation; never run; up to date;
stale after new commits; running; failed) and "Run all". Their results become findings: the same vulnerability named by
two tools is one finding, with its severity, CVSS, CVE, the fixed version, the dependency path and the tools that found
it. A finding is new, known, fixed (no tool reports it any more, or its issue closed or its pull request merged) or has
an accepted risk (a reason and a term of 30 to 365 days; it comes back at the end of the term or when its severity
rises). "Create issue" and "Create issue and prioritize" file it with the suggested fix, labelled `security`; findings
one upgrade fixes share an issue, planned on the project's Fix workflow. The Summary gains a Security card and the tab a
count of its open findings. A secret's value never reaches the screen, the store or an issue. The tools of the next
phases (Semgrep, Trivy, zizmor, Electronegativity, OpenSSF Scorecard, licenses, OWASP ZAP) are listed as coming.
Severities now have four levels, in the same colours on the Quality tab: critical red, high orange, medium yellow, low
blue.
