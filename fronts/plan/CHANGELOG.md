# @craftorio/front-plan

## 1.6.0

No changes in this release.

## 1.5.0

### Minor Changes

- 0073a11: Mockups: the designer's provider and model are selectable (#194). `mockups:create-screen`, `mockups:recreate` and `mockups:chat` take `provider` and `model` (default Claude + Fable 5.2, `claude-fable-5-2`), passed to the mockup-generate run as `designer_provider` / `designer_model` and recorded on the screen (`mockups:list` `designer_provider` / `designer_model`); `mockups:estimate` prices the chosen model. The mockup-generate workflow offers Grok Build and creates new screens with Fable 5.2 by default.
- b73c3bc: Mockups with a remote engine (#195). `mockups:open-editor` answers `reason: 'no-host'` when the engine has no window to open (a server) and `reason: 'refused'` when the host refused, so the page falls back. The engine's HTTP server serves `GET /mockup/<projectId>/<path>` behind the token, sandboxed as `mockup://` (no network, opaque origin); the Kit samples and the editor's canvas use it in a browser and in the desktop app attached to a remote engine (`MockupModel.mockupUrl`). The remote desktop app opens its own editor window on the engine; a browser opens the editor inside the page.
