---
"@craftorio/desktop": patch
---

On Windows a run whose merge hits a conflict no longer stays stuck in the middle of a rebase: the engine finds the rebase folder by the path git reports and aborts it as on Linux (#501). v1.11.0's Windows build failed on it and that release was not published.
