# Project wizard: where the documents live

How the new-project wizard asks where a project's intents, specs and plans are written (#304) and what it saves.

- Both step 1s (import and create) end with the question (`wizard-docs`, `fronts/build/views/projects/project-wizard-docs.js`):
  `data-question="docs"` (This repository, the default | Another repository | Local only), then for another
  repository `docs-repo` ("Which repository": An existing one, the select `wizard-docs-repo` of the workspace's
  other projects, never the one being made; A new one, `wizard-docs-new-name` and `docs-visibility`, Private by
  default, `wizard-docs-lockdown` when private). Each is its own `wizard-question` group.
- The choice lives in `cur.docs`, never in `cur.answers` (`onboarding:create` validates those), is resumed with the
  wizard's picks (`project-wizard-resume.js`) and shown on the review's project card (`wizard-review-docs`).
- Finish saves it as the project's `docs` with `api.updateProject`: `{ mode: 'local' }` (the engine makes
  `<workspace>/documents/<id>`, a git repository without a remote), `{ mode: 'repo', project }`, or
  `{ mode: 'new', name, visibility }`; nothing for this repository. The engine does not keep `mode: 'new'` yet
  (`cleanDocs` drops it): creating the repository on the platform, the private one locked down as craftorio-docs
  is, is a follow-up.
