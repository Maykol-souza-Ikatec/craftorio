---
"@craftorio/engine": patch
---

The Oracle's checker runs a project's test command with the suite's allowlisted environment, and refuses an argument that names a path outside the scratch checkout (symbolic links included).
