---
"@craftorio/ui-kit": patch
---

The Start drawer's button is no longer blocked by a run that only waits (#443): with concurrent runs off, a run at a human gate or waiting for its PR merge gives its slot back (#423), so Start stays enabled; a run working still blocks it.
