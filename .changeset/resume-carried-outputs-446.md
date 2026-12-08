---
"@craftorio/engine": patch
---

A run resumed from a run that was itself a resume keeps the earlier steps' outputs (#446): resuming from suite reaches the fix loop instead of failing on `steps.develop.output`; a prompt that joins a missing list renders empty, and a prompt's render error names its template.
