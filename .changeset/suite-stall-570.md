---
"@craftorio/engine": patch
"@craftorio/shared": patch
"@craftorio/front-build": patch
---

A test suite that keeps moving is no longer cut for its total time (#570): a suite step without a `timeout:` (none in the bundled workflows) is stopped only when nothing moved for 10 minutes (no output, no work by its processes), and the gate and the run chat say "stopped: nothing moved" apart from failing tests, with no healer when no test failed.
