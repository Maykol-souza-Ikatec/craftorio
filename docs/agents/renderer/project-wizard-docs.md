# Project wizard: where the documents live

How the new-project wizard asks where a project's intents, specs and plans are written (#304) and what it saves.

- Both step 1s (import and create) end with the question (`wizard-docs`, `fronts/build/views/projects/project-wizard-docs.js`):
  `data-question="docs"` (Local only | This repository | Another repository, each with one line on what it
  commits where, `onboarding.new_docs_<v>_text`; #475 the default is Local only on an import and This repository
  for a project Craftorio creates, derived from `model.source`, never saved until answered; an unanswered import
  whose repository manifest declares `docs` picks nothing, says so in `wizard-docs-manifest` and saves nothing, so
  the manifest decides as in `docs-location.js`), then for another
  repository `docs-repo` ("Which repository": An existing one, the select `wizard-docs-repo` of the workspace's
  other projects, never the one being made; A new one, the note `wizard-docs-new-manual` (Craftorio does not create
  it yet, so the person learns it before Finish), `wizard-docs-new-name` and `docs-visibility`, Private by
  default, `wizard-docs-lockdown` when private). Each is its own `wizard-question` group.
- The choice lives in `cur.docs`, never in `cur.answers` (`onboarding:create` validates those), is resumed with the
  wizard's picks (`project-wizard-resume.js`) and shown on the review's project card (`wizard-review-docs`).
- Finish saves it as the project's `docs` with `api.updateProject`: `{ mode: 'local' }` (the engine makes
  `<workspace>/documents/<id>`, a git repository without a remote), `{ mode: 'repo', project }`, or
  `{ mode: 'new', name, visibility }`; nothing for this repository. An incomplete choice (An existing one with
  no project, A new one with no name) keeps Next disabled (`docs.complete()`), so nothing falls back to this
  repository silently.
- The engine refuses `mode: 'new'` (`refuseNewDocsRepo` in `projects.js`, called by `cleanDocs`): a simulated
  engine names the simulation, a real one says to create the repository by hand and pick it in Project
  Settings. `projects:update` saves the rest of Finish's patch (workflows, kind) first, so only the documents
  choice fails, in Finish's toast. Creating the repository on the platform, the private one locked down as
  craftorio-docs is, is a follow-up.
