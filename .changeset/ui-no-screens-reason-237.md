---
"@craftorio/engine": minor
"@craftorio/shared": minor
---

A UI change with nothing to see no longer loops back to develop for its screens (#237): develop may answer `screenshots: []` with `no_screens_reason` (logged at the capture and shown to the UI reviewer), and when every changed UI file is in a screen's `views/<view>/` folder, a screenshots step with `derive_views: true` captures them as `--view <view>` without asking develop (the new `ui_files_without_view` filter); if none can be captured, develop is asked once.
