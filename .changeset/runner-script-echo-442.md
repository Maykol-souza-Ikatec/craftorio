---
"@craftorio/engine": patch
---

A CI failure is no longer read as a runner failure because the job's script, echoed in the log, mentions one (#442): only the job's output counts, so a real failure goes to the agent instead of a useless re-run and a human gate.
