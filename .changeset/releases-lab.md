---
"@craftorio/front-build": minor
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/shared": patch
"@craftorio/desktop": patch
"@craftorio/web": patch
---

Releases LAB (#270, Developer mode): a redesigned Releases screen beside the current one. It shows indicators (time since the last release, queue, cost, tests, interval), the steps of the release, and the next release drawn by the project's release flow (the roadmap's release and its progress, per merge, release train, RC → stable with its candidates). The suggested version comes with its reason, the alternatives and the issues that decided it, and the roadmap's name wins. The shipped releases show as a timeline with kinds, areas, tests and the code between tags, and a compare page takes any two releases or a release and the next. A new channel, `releases:overview`, builds all of it from what the engine keeps. The buttons are the existing release channels: run the checks, notes, Hold, Promote, run summary. What the engine does not keep yet (the train's schedule, a release per merge) says so.
