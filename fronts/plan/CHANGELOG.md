# @craftorio/front-plan

## 1.9.0

### Minor Changes

- 20d14d7: Issues carry their intent (#277): a `type:<t>` label (feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert) is picked in New issue (with a suggestion from the title), proposed with its reason by the Product Owner at triage (the owner confirms or changes it on the draft before Create), picked on an Inbox card (its issues are filed with it), created on GitHub when missing when an issue is filed, read from the legacy `bug` / `enhancement` labels and GitHub's native issue type, and shown as a chip on Backlog rows, roadmap items and the issue's detail.

## 1.8.1

No changes in this release.

## 1.8.0

No changes in this release.

## 1.7.0

### Minor Changes

- db37f97: Documents editor (#263): the toolbar shows one highlighted primary action by the document's state. A draft or proposed document no run is writing is accepted from the screen (Accept intent / Sign off spec / Accept plan, after a confirmation, one local commit, nothing pushed); during a run's edit it is Send to review, at its approval the sign-off's Accept, and an accepted document offers the next stage (Write the spec / Write the plan / Create the issues). A disabled one says why in its tooltip, and the last stage says so. A draft intent no longer starts its writer when opened.

### Patch Changes

- a02c1f3: Documents editor (#264): the folder under the title and the Product Owner's "Create the epic and one issue per phase" request name the documents' real folder (`intents/<item>/` when the project keeps them in another repository, #259), and a status never shows its front matter's inline comment (`proposed # note` reads `proposed`) in the editor, the list or the Intents tab.
- af3496e: Mockups editor, Interact mode: a screen behaves as a page inside itself. An in-page link (#id), a label, a radio, a checkbox or a <summary> keep their own click, so CSS-only tabs and sections work, while a link to another screen still follows its flow and a link elsewhere stays stopped.

## 1.6.0

No changes in this release.

## 1.5.0

### Minor Changes

- 0073a11: Mockups: the designer's provider and model are selectable (#194). `mockups:create-screen`, `mockups:recreate` and `mockups:chat` take `provider` and `model` (default Claude + Fable 5.2, `claude-fable-5-2`), passed to the mockup-generate run as `designer_provider` / `designer_model` and recorded on the screen (`mockups:list` `designer_provider` / `designer_model`); `mockups:estimate` prices the chosen model. The mockup-generate workflow offers Grok Build and creates new screens with Fable 5.2 by default.
- b73c3bc: Mockups with a remote engine (#195). `mockups:open-editor` answers `reason: 'no-host'` when the engine has no window to open (a server) and `reason: 'refused'` when the host refused, so the page falls back. The engine's HTTP server serves `GET /mockup/<projectId>/<path>` behind the token, sandboxed as `mockup://` (no network, opaque origin); the Kit samples and the editor's canvas use it in a browser and in the desktop app attached to a remote engine (`MockupModel.mockupUrl`). The remote desktop app opens its own editor window on the engine; a browser opens the editor inside the page.
