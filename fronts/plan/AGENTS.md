# fronts/plan: agent notes

Read first: [renderer.md](../../docs/agents/renderer.md) (the topic index: read the subtopic you
touch, always [ui-conventions.md](../../docs/agents/renderer/ui-conventions.md) for a screen).

- **Check a screen** with `npm run screenshot -- --view <view> …` (its seed module in
  `scripts/screenshot/views/`) or `npx electron scripts/smoke.js <out.png>`, never a hand-written
  script that launches the app, and never real terminals or real runs.
- **A screen is a folder** `views/<view>/` calling `registerView`; run `npm run docs` for the page's
  file lists, never edit `index.html` by hand. Visible text goes through `t('area.key')`.
- **Documents** (`views/docs/`, #319): the composer is `docs-new-item.js`, the item cards, track
  and filters are `docs-list.js`; an item's state (stages, badge, next action, who it waits for)
  comes from `packages/shared/doc-item-state.js` (`DocModel.itemState`), never computed in a view.
  `docs.js` sits near the 1,000-line cap: new parts go to a module of their own.
- **A front never requires another front**: shared code goes to `packages/ui-kit/` or
  `packages/shared/`; this front's engine side (`engine/`) is reached only through `window.api`.
