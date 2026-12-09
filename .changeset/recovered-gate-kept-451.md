---
"@craftorio/engine": patch
---

A run waiting at a human gate keeps that same gate (same id and message) when the app restarts, instead of asking it again under a new id, and a gate asked again the same way while it is open no longer wakes the Oracle (#451).
