---
"@craftorio/engine": patch
---

A Local run whose push of main is rejected because origin/main moved no longer ends as a success with its commits only on the local main: the local main goes back on origin/main, resolve_merge rebases the run onto it and the push is tried again (2 rounds, then the owner); a push refused for another reason (auth, network, a protected branch) ends the run as failed with the reason (#370).
