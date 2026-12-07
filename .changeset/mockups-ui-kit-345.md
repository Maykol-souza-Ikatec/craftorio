---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/front-plan": minor
"@craftorio/shared": minor
---

The UI kit inside the Mockups screen (#345): a project without a kit opens on "Build the project's UI kit" with the build's moments (reading the code, building the components, checking lint and axe), the elapsed time and the usual duration, and a secondary "Draw a draft without a kit"; a draft without a kit shows "Draft · no kit" and never offers Freeze ("build the UI kit before freezing"); the Kit drawer lists the kit components the mockup uses and the new ones with "Promote to kit", the kit's health (lint, axe, Storybook, unknown when not measured), and outlines a component's uses on the canvas. The engine pushes `mockups:kit-progress` and records the kit's checks.
