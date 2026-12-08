---
order: 300
---

<!-- section:workflows -->
## Write doc (`workflows/write-doc.yaml`)

Plan & Design. One run per stage document of a work item (`docs/work/<item>/intent.md`, `spec.md`
or `plan.md`, with its pt-BR translation next to it), started from the **New item** composer at
the top of the **Documents** screen (#319): the idea, a suggested title with its dated folder, where
to start (Intent, Spec or Plan), a reference screen and several writers (AI Arena), with the time and
cost estimate. While the writer works the composer shows the run's four steps and Stop; when the draft
is ready, **Open and review**. The writer drafts the document, you edit it with the writer by
selection, a reviewer anchors notes to its sections and you sign it off.

Where the documents live (#259): by default in the project's own repository, `docs/work/`. A project's
Settings › **Documents live in** can name another project instead, a documents repository such as
Craftorio's `craftorio-docs`, with its folder (`intents`). The Documents screen then lists, edits and
accepts there. A write-doc run takes its worktree and its `write-doc/<item>-<doc>-<run>` branch from that
repository and merges into its default branch at the accept. The writer and the reviewer still read the
project, the accepted plan's issues are still filed in the project's repository, and nothing is pushed:
you push the documents repository yourself. The run gets `docs_repo`, `docs_folder` and `docs_branch`
from the project when it starts; without the setting they are empty and `docs/work`, as before.
**Local only** (#304) keeps the documents in a git folder of the workspace that is never pushed nor part
of any repository; the Documents screen and the runs work the same. The project wizard asks where the
documents live when a project is created or imported (#475: local only by default on an import, so
Craftorio never commits into a repository unasked, and this repository by default for a project it
creates; or another repository; an import whose `.craftorio/project.yaml` declares `docs` follows it
unless answered); a new documents repository is not created by Craftorio yet, so that choice is refused with
what to do (create it on the platform, add it to the workspace, pick it in Settings).

| Stage | Who | What it does |
|---|---|---|
| scope | writer | Reads the item and lists the screens of the app worth showing |
| evidence | the screenshot command | Captures those screens (never blocks) |
| compete | up to 5 writers **in parallel** (`writers` 2-5 only) | **Arena mode** ("Several writers", #648): each writer drafts the document on its own; at least one must answer |
| draft | writer | Writes the first draft and its translation (`document.md` in the run folder); in Arena mode it merges the best of the drafts into one |
| review | reviewer | Runs right after the draft (#366): notes anchored to the sections, scored on the document skill's rubric |
| edit | you + the writer | You read the draft with the score and the notes; each request of the Documents screen (a selection, its text, pasted images) is a writer turn, one commit per request. **Review again** runs the reviewer on the changed text; **Accept intent** / **Sign off spec** / **Accept plan** ends it |

Outputs (pipelines, chains): `document` (the draft's text) and `issue` (the issue the run was
started from, when there is one). #648: the former Writer & Reviewer (`writer-reviewer.yaml`) and
AI Arena (`ai-arena.yaml`) workflows are aliases of this one: a saved pipeline, a repository
manifest or a roadmap stage that names them runs `write-doc.yaml`. Their screens left the menu;
past runs still open from Workflows › Runs › **Open run**.
