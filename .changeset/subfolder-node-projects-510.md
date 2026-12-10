---
"@craftorio/engine": patch
---

A repository with no lockfile at its root and one Node project per subfolder (`backend/`, `frontend/`) gets each subproject's dependencies installed from the shared cache, so its first suite finds its tools, and the dependency check reads each subproject's package.json and lockfile instead of skipping (#510).
