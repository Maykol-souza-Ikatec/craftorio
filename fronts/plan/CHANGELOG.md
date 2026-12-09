# @craftorio/front-plan

## 1.11.1

No changes in this release.

## 1.11.0

No changes in this release.

## 1.10.0

### Minor Changes

- 7273887: The Documents editor shows one language (#332): the document opens in your documents language, set once in Settings › General › Language › Documents (by default the interface's), with no EN / PT tabs; the other language follows each accepted change, a line says so only when the translation fell behind, and the English original opens read-only from a discreet "More" menu, with nothing that writes while it is shown.
- 5f6e0d0: The document editor reviews the writer's changes one at a time in the section pane (#326): each change named after its request, before and after as plain text with only the changed words marked, Looks good / Undo / Ask for an adjustment, the changes left counted per section and in the next-step bar, and a discreet link to the git-like view; a change that only records a chosen option enters reviewed.
- 4902951: Documents editor: each open decision of a document shows as an option card ("Recommended" marked, "Other" with free text); the focus moves to the next unanswered decision, one control accepts every recommendation, and "Record N decisions" sends every answer to the writer in one pass (#327). `run:request-edit` takes the `decisions` and write-doc's edit step renders them with its `decisions_prompt`; the commit that records them enters the change review as reviewed, and the document lint accepts an answered decision (`**Chosen:**` / `**Escolhido:**`).
- d3a7150: The document editor reviews by sections (#325): the document's sections with their review state on the left, one section on the right with previous / next links, the next step as the only filled button in a bottom bar that says why it is off, and the writer's chat in a drawer opened by its button or a selected passage, in English or in pt-BR (#321); every disabled control says what it waits for (#322).
- 7d8a7e5: The document editor shows the reviewer's verdict as a score coloured by quality with a verdict in words (#329), lists the open notes apart, pinned to their sections (each section counts its notes, old notes sit under General) with Apply, Edit and Discard (with Undo), and makes the next note action or the sign-off the next-step bar's only filled button: the sign-off panel over the document is gone for intents, specs and plans.
- 6c4afed: The document editor's writer drawer asks from a selected passage ("Apply now" or "Queue"), shows each queued request with its section and passage so it can be edited or removed before sending, closes from × at its top right or with Esc, and, while a write-doc run works, shows the run's moment (first draft, applying requests, reviewer reading, merging, filing issues) with its elapsed time and the usual duration from past runs (#328, closes #320).
- b2c2ab3: The Documents screen is redesigned (#319): one centred column with the New item composer on top (the idea, a suggested title, where to start, the estimate, the writer's progress and the ready draft), then one card per item with its title, a state badge, the five-stage track and the actions of its state, and filters with their counts (Needs you, In progress, Shipped, Stopped).
- ce2db4e: A new intent can start with a short interview (#333): the New item composer offers "Start with an interview" (recommended, preselected) or "Write directly"; the writer first restates the idea ("I understood it like this") until you say it is right, rewriting it whole after each adjustment, then asks 4 to 6 questions, one per card, with a recommended option, "Other", back and skip; each answer enters the draft beside it at once, and "Done, go ahead and write" (at any time) writes the draft, every skipped question an open decision with the writer's recommendation.
- b1e7618: The Mockups editor puts the canvas first (#343): the screen at its real size scaled to fit (Fit · N%, 100%, 50%, − / +, drag to pan inside the canvas), a floating toolbar (Draw | Interact, device, zoom, Focus) with shortcuts, a slim header with one health pill, a bottom bar with Ask the designer, Versions, Kit, More and one filled next step (Review this screen → Freeze → Prepare issues / Start a development run), a More menu whose disabled entries say why, and Focus mode (F, Esc leaves). The kit gains one line-icon set (`window.Icons`).
- 6d4f98a: The Mockups designer is a bottom drawer (#344), closed by default and opened by Ask the designer or by the floating selection bar (Ask the designer, Link to a screen, Promote to the kit). While it draws, the drawer says "Drawing vN · elapsed · usually takes ~usual", the canvas keeps the previous version with a "vN on its way" chip, and new requests wait in a queue sent together afterwards; a failed turn says what failed, shows "vN failed · vN-1 kept" and offers Try again as the next step. Versions and variants live in a bottom strip, with Compare as a mode of it, and the chat cost (per turn and total) sits in the drawer.
- b382495: Mockups can be frozen and linked to a document (#346). "Freeze vN" needs the UI kit; afterwards the issues drawer is offered, never forced: "Freeze without creating issues now" keeps the version frozen and makes the next step "Start a run" or "Prepare the issues for this screen", which stays reachable from More. More › "Link to a document" opens a picker of the project's documents (title, Intent/Spec, stage): a spec lists its screens plus "New screen in this spec" with requirement chips, an intent takes the mockup as a visual reference, and an accepted spec takes the link as a change to review. The linked menu starts with "Linked to: Spec X · screen Y", then "Change the link…" and "Unlink" (with Undo); a newer mockup version marks the link outdated.
- 5ac634d: The UI kit inside the Mockups screen (#345): a project without a kit opens on "Build the project's UI kit" with the build's moments (reading the code, building the components, checking lint and axe), the elapsed time and the usual duration, and a secondary "Draw a draft without a kit"; a draft without a kit shows "Draft · no kit" and never offers Freeze ("build the UI kit before freezing"); the Kit drawer lists the kit components the mockup uses and the new ones with "Promote to kit", the kit's health (lint, axe, Storybook, unknown when not measured), and outlines a component's uses on the canvas. The engine pushes `mockups:kit-progress` and records the kit's checks.
- b54ec63: A plan's sign-off finishes the job (#331): before the click it lists the issues it will create (title, labels, the language chosen right there), the epic they go under (an existing epic of the item first, otherwise a new one) and the roadmap stage (a new stage, the next open stage, or not on the roadmap now); after the issues are filed they are linked as sub-issues of the epic and placed on the roadmap, and the done state shows their numbers, the epic link, the stage and "Open the Roadmap", with "Try again" when the placement fails.
- 77ea9ae: The plan sign-off follows frame C5b (#376): the issues' preview takes the document's place under "When you accept, these issues will be created", with the review's score band, each row's repository and whether it will be created (or why not), Português first for a pt-BR interface, a "Creating the issues…" progress state after the accept, one accept only (the old epic / Build cards are gone), a roadmap stage that follows the plan's recommendation (one execution and one PR for all by default, one execution per issue only when the plan asks for separate PRs), and skipped intent and spec shown as skipped in the editor's stepper.
- 62aeac7: Repository content language (#420): `language: <BCP-47>` in `.craftorio/project.yaml` sets the language Craftorio writes into the repository (issues, PR/MR texts, commit messages, branch names, the documents' English source), whatever the person's interface language; the project page says it and why, and the plan sign-off locks the issues' language on it.
- 4d7b730: A write-doc draft comes out already reviewed (#366): the reviewer runs right after the writer, the editor opens on the draft with the score and the notes pinned to sections, and the edit gate offers the sign-off directly, or Review again (secondary) once the text changed after the review, whose verdict then says it was given before your changes. The gate reads in the interface language and the New item estimate includes the review.

### Patch Changes

- 80ebcf5: A new workspace runs several workflows at once, up to what this machine supports (#356), so a mockup can be made while the spec is written; when the limit refuses a run, the message says which run is in the way, in your language on the Mockups screen, with a link to Settings › Execution.
- c783fbe: A Documents card opens its document instead of running the next step from the list (#369): an accepted plan's card reads "Open the plan" and opens the plan with its sign-off (issues, epic, roadmap stage) in front, and its Create the issues files them in the language, epic and stage chosen there; an accepted intent's reads "Open the intent", a signed-off spec's "Open the spec", a draft at its edit gate only "Open and edit"; the card's line says what comes next ("Next: create the issues and put them on the roadmap").
- 8762ec2: The document editor's change review follows frame C1 (#362): before and after in the language shown (the pt-BR text with PT open), the answers in view with the change and Enter = Looks good, the counter keeping its position, counts in words ("1 change to review"), the review as the filled next step with Send to review disabled until no change is left, the view tabs One at a time / Whole document / Compare versions, and the changes by request moved from under the sections to the git view.
- df60884: The document editor's decision cards follow frame C2 (#374): one card at a time with a "next" control, each option by its short label (the full text on hover), the section list with one "D1 · to decide" row per open decision and a collapsed "Decided · N" group, "Accept the recommendation" as the filled next step ("D1 · or choose another option above"), "Record N decisions" counting the answered ones so a partial set can be recorded, "Recording… · usually takes ~1 min" then "N decisions recorded in a single pass", and the chosen-option change card's request in the interface language.
- 90f1cd4: The Documents editor opens an item's Maintain stage (maintain.md) on Whole document, so its Incidents table is in view without stepping past the introduction.
- ffad66f: Starting a document on the Documents screen opens it (#364): after Write the intent (or the spec, or the plan) the new item's editor opens at once, where the writer's draft arrives; a "Create another" checkbox next to the start button keeps you on the list with the New item box open and empty (the start kept) for the next item, and stays checked for the rest of the session.
- e798250: The Documents editor names an item's stages like the list's track (#352): editing the intent highlights Intent, and the stepper and the section header read Intent, Spec, Plan, Build, Shipped and Maintain, in English and in Português (Brasil).
- 1cea38e: Documents is a regular screen (#351): a fresh install lists it under Plan & Design without Developer mode and without the LAB badge; Inbox, Discovery, Findings and Errors stay lab screens.
- 9052b71: The Mockups editor's floating toolbar follows the approved design (#360): labelled Draw | Interact and Desktop | Tablet | Phone segments, one zoom group "− Fit · N% +" whose value opens Fit, 100% and 50%, and Focus with its label.
- f534b20: Documents: a new item's suggested title sums the idea up in a few words (no "I want to…" opening, never ending on a preposition), and its card shows the title you accepted from the moment the item is created, not the folder's name (#363).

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
