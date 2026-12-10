---
"@craftorio/engine": patch
---

A run's suite now selects by module for a change anywhere in the engine (`domains/seed` included), since every engine source file belongs to a module of the map, and `npm run check` names a file left out with the module to add it to (#528).
