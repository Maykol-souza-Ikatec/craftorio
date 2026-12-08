---
"@craftorio/engine": patch
---

The supervisor's list_workflows fits its limit again (#443): refactor.yaml's clean_history step had pushed the bundled workflows' list over it, so the supervisor read clipped, unparseable JSON; a step whose type is its own id now leaves the type out.
