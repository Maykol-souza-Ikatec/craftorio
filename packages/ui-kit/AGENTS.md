# packages/ui-kit: agent notes

Read first: [renderer.md](../../docs/agents/renderer.md) (the topic index: read the subtopic you
touch, always [ui-conventions.md](../../docs/agents/renderer/ui-conventions.md) for a screen).

- **Check a screen** with `npm run screenshot -- --view <view> …` (its seed module in
  `scripts/screenshot/views/`) or `npx electron scripts/smoke.js <out.png>`, never a hand-written
  script that launches the app, and never real terminals or real runs.
- **Visible text** goes through `t('area.key')` with its key in `packages/shared/i18n/en.json` and
  `pt-BR.json`; read `t()` when drawing, never once at load.
- **Requires only `packages/shared/`** (layer `renderer`); stylesheets are global, so class names
  are per screen, and colours and gaps come from the `:root` tokens of `style.css`.
- **A ⋮ / ⋯ menu is the shared menu** (`menu.js`, `menu.css`, #748), never a screen's own:
  `Menu.menuHtml(items, { label, testid, className })` (entries `{ id, icon | iconHtml, label, title,
  disabledReason, danger, testid, attrs }`, `{ divider: true }`; a refused entry stays `aria-disabled`,
  its reason in its tooltip), then `Menu.bindMenu(menuEl, { onPick, onClose, anchor })`.
- **Icons come only from the kit** (#503): `Icons.icon(name)` from `icons.js`, copied from Lucide by
  `scripts/lucide-icons.js`; no inline `<svg>` (`npm run check`, rule `inline-icons`; illustrations
  are listed in `scripts/inline-icons.js`). The same action has the same icon everywhere.
- **"What is happening now" is the shared activity line** (`activity-line.js`, #781): see ui-conventions.md.
