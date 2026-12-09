// The app's menu (#748): one component for every ⋮ / ⋯ menu (the roadmap stage's, the roadmap bar's,
// the Backlog card's), so a new screen draws its menu with it instead of building its own.
// - menuHtml(items, { label, testid, className }): a role="menu" (class "ui-menu") with, per entry
//   { id, icon?, iconHtml?, label, title?, disabledReason?, danger?, testid?, attrs? }, a
//   role="menuitem" button: a fixed icon slot first (.ui-menu-icon, empty when the entry has none; `icon`
//   is text, escaped, `iconHtml` the caller's own SVG), then its label. A refused entry
//   (`disabledReason`) stays, dimmed, aria-disabled (never `disabled`: the keyboard still reaches it),
//   its reason in its title only: no line of text between the entries. `danger` marks a destructive
//   entry (ui-menu-danger). `checked` (true / false, #750) makes an on/off entry: role="menuitemcheckbox",
//   aria-checked, a ✓ in its icon slot. `attrs` is the caller's raw markup (its data-* hooks). { divider: true } is a
//   role="separator"; falsy items are skipped and dividers collapse (never first, last or twice).
// - bindMenu(menuEl, { onPick, onClose, anchor }) → { close() }: arrows (wrapping), Home / End move
//   between the entries (dividers skipped, refused entries reached); Enter clicks the focused entry; a
//   click on an allowed entry calls onPick(id); Escape calls onClose('escape'); a press or a click
//   outside the menu and its `anchor` (the button that opened it, or a function returning it) calls
//   onClose('outside'), once (a target already gone from the page is ignored). ENTRY: the entries' selector. close() removes the
//   listeners; a screen that redraws an open menu binds the new element again. The look is menu.css.
//   #131: a scroll that can move the anchor (the document or a container of the anchor) calls onClose('scroll'), a
//   resize of the window onClose('resize'): a placed menu does not follow its button. The keys keep the focused entry
//   inside a cut menu's own scroll.
// - bindLater(menuEl, opts, isCurrent) (#332): bindMenu deferred past the opening click, the first entry focused.
// - place(menuEl, anchorEl, { gap }) (#131): puts an open menu in the window (position: fixed, the rule of
//   run-list.js's placePopover): below its anchor, right-aligned with it, above it when there is no room below,
//   never under the app's header (header.topbar) nor past the window's bottom; when neither side has room, the larger
//   side with its own scroll (an inline max-height), scrolled to its first entry.
// Browser: window.Menu; Node: module.exports.
// load: early (the views draw their menus with it)
(function (root) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const SEP = '<div role="separator" class="ui-menu-sep"></div>';
  // the selector of a menu's entries (plain and on/off), for a screen that focuses the first one
  const ENTRY = '[role="menuitem"], [role="menuitemcheckbox"]';

  function entryHtml(e) {
    const why = e.disabledReason || '';
    const title = why || e.title || '';
    const icon = e.iconHtml != null ? e.iconHtml : e.checked != null ? (e.checked ? '✓' : '') : esc(e.icon || '');
    const role = e.checked != null ? 'menuitemcheckbox' : 'menuitem'; // #750: an on/off entry
    const checked = e.checked != null ? ` aria-checked="${!!e.checked}"` : '';
    return `<button type="button" role="${role}"${checked} class="ui-menu-item${e.danger ? ' ui-menu-danger' : ''}" data-menu-id="${esc(e.id)}"`
      + `${title ? ` title="${esc(title)}"` : ''}${why ? ' aria-disabled="true"' : ''}${e.testid ? ` data-testid="${esc(e.testid)}"` : ''}${e.attrs ? ` ${e.attrs}` : ''}>`
      + `<span class="ui-menu-icon" aria-hidden="true">${icon}</span><span class="ui-menu-label">${esc(e.label)}</span></button>`;
  }

  function menuHtml(items, { label = '', testid = '', className = '' } = {}) {
    const rows = [];
    for (const it of items || []) {
      if (!it) continue;
      if (it.divider) { if (rows.length && rows[rows.length - 1] !== SEP) rows.push(SEP); continue; }
      rows.push(entryHtml(it));
    }
    while (rows[rows.length - 1] === SEP) rows.pop();
    return `<div class="ui-menu${className ? ` ${esc(className)}` : ''}" role="menu"${label ? ` aria-label="${esc(label)}"` : ''}${testid ? ` data-testid="${esc(testid)}"` : ''}>${rows.join('')}</div>`;
  }

  function bindMenu(menu, { onPick, onClose, anchor } = {}) {
    const doc = menu.ownerDocument || root.document;
    const win = doc.defaultView || root;
    let open = true;
    const entries = () => [...menu.querySelectorAll(ENTRY)];
    const refused = (el) => el.getAttribute('aria-disabled') === 'true';
    const entryOf = (target) => { const el = target?.closest?.(ENTRY); return el && menu.contains(el) ? el : null; };
    const onKey = (e) => {
      const list = entries();
      const at = list.indexOf(doc.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        if (list.length) reveal(list[(to + list.length) % list.length]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish('escape');
      } else if (e.key === 'Enter' && entryOf(e.target)) {
        e.preventDefault(); // one click, ours: a refused entry ignores it
        entryOf(e.target).click();
      }
    };
    // focus an entry without scrolling the page, then scroll the menu's own box (#131: a cut menu) to show it
    function reveal(el) {
      el.focus({ preventScroll: true });
      const top = el.offsetTop || 0;
      const bottom = top + (el.offsetHeight || 0);
      const box = menu.clientHeight || 0;
      if (!box) return;
      if (top < menu.scrollTop) menu.scrollTop = top;
      else if (bottom > menu.scrollTop + box) menu.scrollTop = bottom - box;
    }
    const onClick = (e) => { const el = entryOf(e.target); if (el && !refused(el)) onPick?.(el.getAttribute('data-menu-id')); };
    const anchorEl = () => (typeof anchor === 'function' ? anchor() : anchor);
    const inside = (target) => {
      const a = anchorEl();
      return menu.contains(target) || !!(a && a.contains(target));
    };
    // a target no longer in the page (the click that opened the menu redrew the screen, its button gone) is not outside
    const onDoc = (e) => { if (e.target?.isConnected !== false && !inside(e.target)) finish('outside'); };
    // #131: a scroll that can move the menu's button (a scroll does not bubble: heard in capture) closes it: the
    // document's or one of the button's containers; a log scrolling elsewhere (a live run, the PO's feed) and the menu's
    // own scroll keep it open
    const onScroll = (e) => {
      const t = e.target;
      const a = anchorEl();
      if (!t || t === doc || t === doc.documentElement || t === doc.body || t === win || (a && t.contains?.(a))) finish('scroll');
    };
    const onResize = () => finish('resize'); // a placed (fixed) menu would stay at its old place
    function close() {
      open = false;
      menu.removeEventListener('keydown', onKey);
      menu.removeEventListener('click', onClick);
      doc.removeEventListener('mousedown', onDoc);
      doc.removeEventListener('click', onDoc);
      doc.removeEventListener('scroll', onScroll, true);
      win?.removeEventListener?.('resize', onResize);
    }
    function finish(why) {
      if (!open) return;
      close();
      onClose?.(why);
    }
    menu.addEventListener('keydown', onKey);
    menu.addEventListener('click', onClick);
    doc.addEventListener('mousedown', onDoc);
    doc.addEventListener('click', onDoc);
    doc.addEventListener('scroll', onScroll, true);
    win?.addEventListener?.('resize', onResize);
    return { close };
  }

  // bindLater(menuEl, opts, isCurrent) → { close() } (#332): bindMenu(menuEl, opts) once the click that opened the menu
  // is over (it must not count as a click outside), then its first entry focused; nothing is bound when the handle was
  // closed meanwhile or isCurrent(handle) is false by then (the screen replaced or closed the menu)
  function bindLater(menu, opts, isCurrent = () => true) {
    const opened = { bound: null, closed: false, close() { this.closed = true; this.bound?.close(); } };
    setTimeout(() => {
      if (opened.closed || !isCurrent(opened)) return;
      opened.bound = bindMenu(menu, opts);
      menu?.querySelector?.(ENTRY)?.focus?.({ preventScroll: true });
    }, 0);
    return opened;
  }

  const EDGE = 6; // px kept free at the window's edges (run-list.js's POP_EDGE)
  function place(menu, anchor, { gap = 4 } = {}) {
    if (!menu || !anchor?.getBoundingClientRect) return;
    const doc = menu.ownerDocument || root.document;
    const win = doc.defaultView || root;
    // #514: measured at the window's left edge (placePopover's rule): at its static place, near the right edge, a fixed
    // menu shrinks to the room left there, then widens up to the window's edge once moved
    Object.assign(menu.style, { position: 'fixed', left: '0px', top: '0px', right: 'auto', bottom: 'auto', maxHeight: '', overflowY: '' });
    const a = anchor.getBoundingClientRect();
    const h = menu.scrollHeight || menu.getBoundingClientRect().height;
    const w = menu.offsetWidth || menu.getBoundingClientRect().width;
    const vw = doc.documentElement?.clientWidth || win.innerWidth;
    const vh = doc.documentElement?.clientHeight || win.innerHeight;
    const topLimit = Math.max(EDGE, doc.querySelector?.('header.topbar')?.getBoundingClientRect().bottom || 0);
    const [below, above] = [vh - EDGE - (a.bottom + gap), a.top - gap - topLimit];
    let top;
    if (h <= below) top = a.bottom + gap;
    else if (h <= above) top = a.top - gap - h;
    else if (above > below) { top = a.top - gap - above; menu.style.maxHeight = `${above}px`; }
    else { top = a.bottom + gap; menu.style.maxHeight = `${Math.max(0, below)}px`; }
    if (menu.style.maxHeight) menu.style.overflowY = 'auto';
    menu.style.top = `${Math.round(top)}px`;
    menu.style.left = `${Math.round(Math.max(EDGE, Math.min(a.right - w, vw - EDGE - w)))}px`;
    menu.scrollTop = 0;
  }

  const api = {
    ENTRY,
    bindLater,
    bindMenu,
    menuHtml,
    place,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Menu = api;
})(typeof window !== 'undefined' ? window : globalThis);
