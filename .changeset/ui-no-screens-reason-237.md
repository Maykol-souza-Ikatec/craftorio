---
"@craftorio/engine": minor
"@craftorio/shared": minor
---

A UI change with nothing to see no longer loops back to develop for its screens (#237): develop may answer `screenshots: []` with `no_screens_reason` (logged at the capture and shown to the UI reviewer), and files changed in a screen's `views/<view>/` folder are captured as `--view <view>` without asking develop (the new `view_screens` filter).
