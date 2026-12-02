---
"@craftorio/contract": minor
"@craftorio/engine": minor
"@craftorio/front-plan": minor
"@craftorio/shared": minor
---

Mockups with a remote engine (#195). `mockups:open-editor` answers `reason: 'no-host'` when the engine has no window to open (a server) and `reason: 'refused'` when the host refused, so the page falls back. The engine's HTTP server serves `GET /mockup/<projectId>/<path>` behind the token, sandboxed as `mockup://` (no network, opaque origin); the Kit samples and the editor's canvas use it in a browser and in the desktop app attached to a remote engine (`MockupModel.mockupUrl`). The remote desktop app opens its own editor window on the engine; a browser opens the editor inside the page.
