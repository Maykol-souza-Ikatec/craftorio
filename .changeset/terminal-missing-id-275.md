---
"@craftorio/engine": patch
"@craftorio/ui-kit": patch
"@craftorio/shared": patch
---

Terminals (#275): a live, CLI or resumed-CLI terminal with no session id, and a log terminal with no log path, are refused with a client error naming what is missing instead of building a lookup or a path from `undefined`; the terminal buttons answer an inline message without asking the engine. The test whisper stand-in no longer writes `undefined.txt` in the current folder when a bare `node --test` runs it without arguments.
