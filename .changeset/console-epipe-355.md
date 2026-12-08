---
"@craftorio/desktop": patch
---

The desktop app no longer crashes with an "EPIPE: broken pipe" error dialog when the terminal or redirected output it was started from goes away (#355): its console writes are dropped and the app keeps running.
