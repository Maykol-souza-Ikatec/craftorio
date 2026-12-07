// @ts-check
// The shared dialog behaviour behind app.js's openModal / closeModal (#389): one overlay at a time,
// the focus held inside and given back. window.Dialog = { open(el, opts), close(el), closeOthers(el, opts), isOpen(el) }.
// - open(el, { opener, initialFocus }): first closes the other layers (closeOthers), remembers the opener
//   (document.activeElement by default), shows el (removes `hidden`), moves the focus to its first field
//   (input, select, textarea), else its title (h2/h3, made focusable with tabindex=-1), else its first button.
// - closeOthers(el, { keep }): the open `.modal`s other than el (and than `keep`, a selector), the Start drawer
//   (closeDrawer, start-drawer.js), the Supervisor drawer (closeSupervisor), the Notifications panel
//   (toggleNotificationCenter(false)), the usage popover (closeUsagePopover) and the project wizard
//   (window.ProjectWizard.close). A modal marked `data-dialog-stack` (#confirm-modal: a question asked over
//   another dialog) closes nothing and the Setup (#setup-modal, closed by its own Finish or Skip) is never closed.
// - Tab and Shift+Tab cycle inside the top dialog; Esc, once the screen's own handlers had it (window, bubbling)
//   and nobody stopped it, clicks its `[data-dialog-cancel]` button when it has one (a pending answer resolves),
//   else closes it. close(el) hides it and gives the focus back to its opener (when still on the page).
// A dialog hidden another way (classList.add('hidden')) leaves the stack at its next open or key.
(() => {
  const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';
  const stack = []; // { el, opener }, the top one last
  const LAYERS = '#drawer, #sup-drawer, #notification-center, .modal'; // what closeOthers may close

  const shown = (el) => !!el && el.isConnected !== false && !el.hidden && !el.classList?.contains('hidden');
  const prune = () => { for (let i = stack.length - 1; i >= 0; i--) if (!shown(stack[i].el)) stack.splice(i, 1); };
  const top = () => { prune(); return stack.at(-1) || null; };
  // what Tab can reach inside el: not disabled, not inside a hidden part, laid out (offsetParent, the browser only)
  const focusables = (el) => [...(el.querySelectorAll?.(FOCUSABLE) || [])]
    .filter((x) => x.offsetParent !== null && !x.closest?.('.hidden, [hidden]'));
  const focus = (x) => x?.focus?.({ preventScroll: true });

  function firstFocus(el, initialFocus) {
    if (initialFocus) return typeof initialFocus === 'string' ? el.querySelector(initialFocus) : initialFocus;
    const list = focusables(el);
    const field = list.find((x) => x.matches?.('input, select, textarea'));
    if (field) return field;
    const title = el.querySelector?.('h2, h3');
    if (title) { if (!title.hasAttribute?.('tabindex')) title.setAttribute('tabindex', '-1'); return title; }
    return list[0] || null;
  }

  /** @param {Element | null} [el] @param {{ keep?: string | null }} [opts] */
  function closeOthers(el = null, { keep = null } = {}) {
    if (el?.hasAttribute?.('data-dialog-stack')) return;
    for (const m of [...document.querySelectorAll('.modal:not(.hidden)')]) {
      if (m === el || m.id === 'setup-modal' || (keep && m.matches?.(keep))) continue;
      close(m, { restore: false });
    }
    const drawer = document.getElementById('drawer');
    if (drawer !== el && drawer?.classList.contains('open') && typeof closeDrawer === 'function') closeDrawer();
    if (document.getElementById('sup-drawer')?.classList.contains('open') && typeof closeSupervisor === 'function') closeSupervisor();
    if (shown(document.getElementById('usage-pop')) && typeof closeUsagePopover === 'function') closeUsagePopover();
    if (shown(document.getElementById('notification-center')) && typeof toggleNotificationCenter === 'function') toggleNotificationCenter(false);
    if (shown(document.getElementById('project-wizard'))) window.ProjectWizard?.close?.();
  }

  function open(el, { opener = document.activeElement, initialFocus = null } = {}) {
    if (!el) return;
    const again = stack.find((d) => d.el === el);
    closeOthers(el);
    // an opener inside a layer that just closed (the Start drawer's button): the focus that layer gave back
    const from = opener?.closest?.(LAYERS) && !shown(opener.closest('.modal')) ? document.activeElement : opener;
    if (again) stack.splice(stack.indexOf(again), 1);
    stack.push({ el, opener: again ? again.opener : from });
    el.classList.remove('hidden');
    focus(firstFocus(el, initialFocus));
  }

  function close(el, { restore = true } = {}) {
    if (!el) return;
    el.classList.add('hidden');
    const i = stack.findIndex((d) => d.el === el);
    if (i < 0) return;
    const [{ opener }] = stack.splice(i, 1);
    if (restore && opener && opener.isConnected !== false) focus(opener);
  }

  function trap(e, el) {
    const list = focusables(el);
    e.preventDefault();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const to = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : i < 0 ? 0 : (i + 1) % list.length;
    focus(list[to]);
  }

  // Tab first, on the way down (capture), so focus never leaves; Esc last, after the screen's own handlers
  function onTab(e) {
    if (e.key !== 'Tab' || e.defaultPrevented) return; // another dialog's own trap (FileView) had it
    const d = top();
    if (d) trap(e, d.el);
  }
  // the dialog on top when the key went down: one opened by this same Esc (the Setup's Skip asks) is left alone
  let atKey = null;
  function onEscStart(e) { if (e.key === 'Escape') atKey = top(); }
  function onEsc(e) {
    if (e.key !== 'Escape') return;
    const d = atKey;
    atKey = null;
    if (!d || d !== top() || !shown(d.el)) return;
    const cancel = d.el.querySelector?.('[data-dialog-cancel]');
    if (cancel) cancel.click(); else close(d.el);
    if (shown(d.el)) close(d.el);
  }
  document.addEventListener('keydown', onTab, true);
  document.addEventListener('keydown', onEscStart, true);
  window.addEventListener('keydown', onEsc);

  window.Dialog = {
    close,
    closeOthers,
    isOpen: (el) => !!top() && stack.some((d) => d.el === el),
    open,
  };
})();
