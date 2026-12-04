---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/front-analyser": minor
"@craftorio/shared": patch
---

Security tab (#256): a code or secret finding's `file:line` opens the file read-only in the tab, its lines marked (Semgrep, Trivy and SARIF ranges) and every finding of the file listed, the clicked one focused; a missing file says so and a secret's value stays masked. "Show on the map" still opens the Code tab's City. New channel `projects:read-file` reads a file inside the project's folder only.
