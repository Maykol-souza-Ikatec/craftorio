# Loading and composition

How each page's file lists are generated (#152) and how the UI kit, the fronts and an app's page compose (#579).

- **How the files are loaded** (#152): each app's page (`apps/<app>/renderer/index.html`) holds its
  `<link>`/`<script>` lines between `<!-- generated:styles -->` / `<!-- generated:scripts -->`
  markers, written by `npm run docs` (`scripts/docs.js`) from the app's composition (below);
  `node scripts/docs.js --check` (CI) fails when they are stale. A new module or stylesheet is a new
  file plus `npm run docs`. Order, per list: the pure modules of `packages/shared/`, the files whose
  header comment has a `load: early` line in any layer (`api-http.js`, `view-registry.js`…,
  `style.css`), then the UI kit (`app.js`, its other root files, its `views/`), then each front of the
  composition in order (its `views/`), then the app's own page files, each group sorted by path
  (`x-part.js` sorts before `x.js`); paths are relative to the page (`../../../packages/ui-kit/app.js`).
  A file that needs another one as it loads (top-level code, not a function called later) says so in
  its header: `load: after views/duo/duo-issue.js (why)`, naming a file of its own package, else one
  of the UI kit (which loads before every front); a CSS file that overrides another's rules too
  (`load: after <file>.css`). The vendor files (`node_modules`) stay hand-kept outside the markers.
  The CSP and the packaged app are unchanged: the page still lists plain files.
  **The page is checked against the module map** (#242): the set of files still comes from the
  composition's folders (`scripts/front-page.js`), and `fronts/modules.json` must hold each one: a
  page file in no module, or in two, makes the generator throw, naming the file (add it to a
  module's `files`). A file the map lists outside those folders is not added. The order stays the
  one above.
  The page is a generated file: `npm run check`'s `generated` rule (`scripts/generated-files.js`)
  fails when the committed page differs from the generated one (`npm run docs` rewrites it). The page
  tests load only the modules they name (`docs/agents/testing/running-and-placement.md`).
- **Composition** (the reorganisation study, #558; phase 3, #579): a **front** is a workspace
  `fronts/<id>/` of `views/` folders, each calling `registerView` as today, plus its stylesheets, its
  `features/` and its `test/`; it registers its screens, its menu entries and its Home cards itself,
  and never names another front: what it offers the others (the project's page, the Projects
  screen and the project dialog, Workflows at a definition, Artifacts at a file, an agent's card) is
  an **action** it registers as it loads (`Actions.register`, `packages/ui-kit/actions.js`), which
  the kit and the other fronts call by name (`Actions.call`) and do without when no shipped front
  offers it (`Actions.has` hides a button, picks a fallback). An **app** (`apps/desktop`, the browser UI the engine serves from
  `apps/web`) lists the fronts it ships in one **composition file** (`<app>/composition.js`): a list
  of front ids, nothing else (`scripts/source-tree.js` `composition()` reads it; without the file an
  app ships every installed front). The page is generated from the composition (the lists above); a
  composition of one front builds that front alone, the default composition builds them all. The
  shell (the app frame, Home, Settings, Setup, Account, the run kernel and the controls) belongs to
  no front: it is the UI kit (`packages/ui-kit`) every composition starts from. The fronts: `analyser`
  (project, analytics, the project city), `build` (projects, backlog with the Roadmap and the Product
  Owner, releases, sessions, workflows, run, runchat, artifacts, supervisor), `plan` (inbox,
  discovery, arena, duo), `ai` (oracle, nightwatch, agents, skills, usage); a front's id is its menu
  group's (decision 7 of 2026-10-24). **Home's cards** (decision 5): Home is the shell's, its content
  the fronts' — each front registers a card with `HomeCards.register` (`packages/ui-kit/home-cards.js`)
  as its `<id>-home.js` loads: its stages of the flow strip with their counts and how a count opens
  the screen, its "What needs you" rows with their one button, its "Today" stats, a banner above the
  body (the Night watch's morning summary) and the clicks of the buttons it draws; a composition
  without a front shows none of its parts, and the Analytics tab hides without the analyser front.
- **Front modules** (#239, phase 2 of #172): `fronts/modules.json` puts every front source file (the
  fronts, `packages/ui-kit`, `packages/shared`, `packages/contract`, the apps' `renderer/`; tests and
  features aside) in exactly one of 33 modules, by layer: 5 `shell/composition` (the apps' pages);
  4 the screens, one per E2E suite of `e2e-suites.json` (`build/run`, `plan/documents`,
  `shell/settings`…, the sub-suites under their parent), plus `ai/home`, `build/home`, `plan/home`
  (the `<id>-home.js` cards); 3 `base/run-kit` (the kit's run parts: `run-*`, `run3d*`, `gate-*`,
  `live-turn`, `agent-chat`, `artifact*`, `diff-viewer*`… and the runs list); 2 `shell/frame`
  (`app.js`, `view-registry.js`, `nav-groups.js`, `menu.*`, `notification-center.*`, `style.css`…);
  1 `base/design-kit` (the other kit controls) and `base/page-api` (`packages/contract`,
  `api-http.js`); 0 `base/models` (`packages/shared`) and `base/i18n` (`i18n.js`, the catalogs,
  `language.js`). Each module lists its `files` globs (a `!glob` takes a file out), its `suites`, and
  the `globals` its page scripts define and the `channels` (window.api methods) its files call,
  written by `node scripts/front-modules.js --write`, never by hand. **A new front file**: a screen's
  file goes in the module of its suite (usually covered already by its `views/<view>/**` glob); a new
  screen folder gets a new layer-4 module with its suite; a kit file goes in `base/run-kit` when it
  belongs to a run, `shell/frame` when it is the app's frame, else `base/design-kit`; a
  `packages/shared` file falls into `base/models` by itself. `npm run check` (rule `front-modules`)
  fails on a file in no module or in two, and on stale globals or channels.
  `node scripts/dep-map.js --modules` reports the modules (files, unit tests, suites), the uses per
  pair of modules (requires + page globals, by name), the uses against the layers (a module using a
  higher layer) and the cycles between modules. Nothing moved: the page loads the same files.
- **Front layers** (#240, the rule of `scripts/layers.js`, `npm run check` rule `layers`): a front
  module uses only the public globals of the layers below it, and requires only their files; two
  modules of one layer never use each other (the screens, layer 4, above all). Layer 0 is the one
  exception: the dual-load shared models (`packages/shared`) require each other. A page global is
  what a page script defines (`window.X =`, a top-level `function X(` or `const X =`), the last
  script loading it winning; a script uses it when it calls or reads it by name (`X(`, `X.`, `X?`)
  or tests it with `typeof X` (#558: `typeof state !== 'undefined' ? state : {}` is a read; a lower
  layer gets the page's state from a getter the frame registers, e.g. `DefaultWorkflow.usePageState`),
  outside comments, strings and regexes (`scripts/dep-map.js` `globalUseEdges`; the module report and
  `scripts/front-module-metrics.js` count the same edges). A name the reading
  file declares (`const`, `let`, `var`, `function`, `class`, a parameter, a destructured name, a
  `catch` binding) is its own, never the global; a property (`x.esc`) or an object key
  (`{ esc: … }`) is no use either. A finding names the reading file and line, the global, the
  defining file and both modules with their layers. `FRONT_FROZEN` of `scripts/layers.js` is empty
  since #245 (it started at 57 uses, the recount of the 56 the issue measured at bdd07ff8): never
  add an entry for a new use, fix it. **The usual fixes**: *move it down* (a helper the design kit
  and the screens share goes into `packages/ui-kit/dom.js`, `load: early`, design kit: `$`, `esc`,
  `errMsg`, `missingChannel`, `NEEDS_RESTART`, `uiLocale`, the `fmt*`/`timeOf`/`dateOf` formatters,
  `openModal`/`closeModal`/`confirmDialog`; a run piece two screens share goes into the run kit, e.g.
  `workflows-runs.js`); *the boot registry* (`PageBoot` in `page-boot.js`, design kit, no DOM: a module registers
  its init with `PageBoot.register(phase, fn, { layer, name })`, phases `start`, `runs`, `home`,
  `opened`, `ready`; `app.js` calls `PageBoot.run(phase)` at each point of its boot, which runs the
  inits in layer order, then registration order, and a failing init is logged without stopping the
  others; the frame names no run-kit or screen init); *an action* (a one-off call up, such as the
  frame refreshing the runs list or repainting Home, goes through `Actions.call`, see above);
  *navigation through the frame* (a screen asks the frame to show another screen at a tab,
  `showView('settings', { tab })`, `showView('workflows', { tab })`; `showView` passes the options
  to the view's `show(opts)`), never by calling that screen's own functions.
- **How a module offers a global** (#246, step 8 of phase 2 of #172): a module with an `entry` in
  `fronts/modules.json` offers only the globals its entry lists. The entry is a types-only script
  that no page loads (`packages/ui-kit/entries/<module>.js` for the kit's modules,
  `fronts/<id>/entries/<module>.js` for a screen: `scripts/front-page.js` loads a workspace's root files
  and `views/<view>/`, nothing deeper), listed in the module's `files` and in `CHECKED` of
  `scripts/typecheck.js` (`jsconfig.pages.json` covers it through its `include` globs). It starts with `// @ts-check` and holds one object,
  `const <Name>Entry = { … };`, one offered global per line under its JSDoc (`/** What it does. */`
  then `esc,`; `name: other,` when the page sets it as `window.name = other`). The checker types each
  offered global from the script that defines it and fails on a name no script defines;
  `packages/contract/page-globals.js` gives each entry's globals one type (`RunKitGlobals`…). **To
  offer one more global**: add it to the entry with its JSDoc, then `node scripts/front-modules.js
  --write` (the module's `globals` become the entry's list and `entry_hash`, a hash of the list and
  its JSDoc, changes: its consumers run their whole tests). `npm run check` fails on an entry missing,
  without `// @ts-check`, offering a global its module does not define or one without JSDoc, a stale
  `globals` or `entry_hash` (rule `front-modules`), and on a read of a global the defining module's
  entry does not offer, naming both files, the global, the entry and both modules (rule `layers`,
  kind `unoffered-global`; a read the layers already refuse is a `front-layer` finding only).
  `UNOFFERED_FROZEN` of `scripts/layers.js` is empty (each entry offers every global another module
  read when it was written) and only shrinks. A module without an entry offers every global its page
  scripts define, unchecked: the base modules and five screens (`build/backlog`, `build/run`,
  `build/roadmap`, `plan/discovery`, `analyser/city-and-quality`) have one; a screen offers none.
- Several runs can be in progress: `state.runs` (run id → view: run, sessions, steps, log, gates) and
  `state.runId` (the one the Run screen shows; #412: the top bar shows no run); `state.run`, `state.sessions`… read the
  selected one. Route anything run-specific by `ev.run_id` and pass the `runId` to `stopRun`,
  `resolveApproval` and the terminals. There is no approval dialog: a gate is answered inside its run
  (the run chats, or the gate card on its Run screen, `renderRunGates`); elsewhere the Run badge, a
  dismissable toast, Home's "What needs you" list and a desktop notification say it waits.
  Nothing a run raises may cover the screen: dialogs are for the user's own clicks.
