---
"@craftorio/engine": patch
"@craftorio/ui-kit": patch
"@craftorio/shared": patch
---

The suite's affected round lists a run's changed files when its base exists only on origin, instead of falling back to the whole suite; the sidebar reads "waiting for merge" (translated) for a run in its PR monitor, and an infrastructure failure seen again after its re-run says no agent was called (#444).
