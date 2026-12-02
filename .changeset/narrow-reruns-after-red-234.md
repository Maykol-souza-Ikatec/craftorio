---
"@craftorio/engine": minor
---

After a red `scope: affected` suite round (#234), the next round runs only the files that failed plus the files the commits since that round reach, instead of the whole affected selection again; the selection's log names both and the round it counts from. The whole suite still runs once before the merge; a red round without a file list (a runner crash) reruns as before.
