// Mockup element inspector (#625, D7): runs inside the editor's canvas, the sandboxed iframe of a mockup
// screen (served on mockup:// by apps/desktop/host/mockups-window.js, which injects this file before
// </body>; sandbox allow-scripts without allow-same-origin, so it reaches no window.api). A click on the
// screen climbs to the nearest element with data-mid (the generator puts one on every node,
// MockupModel.addMids) and posts { type: 'mockup:select', mid, selector, kit, text, box, html, add } (add:
// Shift, Ctrl or ⌘ held, the element joins the selection) to the
// editor (fronts/plan/views/mockups/mockup-editor.js), which draws it as a selection chip in the designer
// chat. describeElement(el) → { mid, selector (ancestors' tag.class, ending with the element's), kit
// (data-kit or null), text (trimmed, at most 200 characters), box ([x, y, width, height] rounded),
// html (outerHTML, at most 300 characters) }. The main window loads it too: there (not in a frame) it
// installs nothing. #835: the editor's { type: 'mockup:mode', mode } switches a click to
// { type: 'mockup:navigate', mid } (Interact mode, the flow decides the target); { type: 'mockup:highlight',
// mids } marks a Compare side's changed elements (data-testid mockup-changed, an outline). #343: a drag on the
// screen posts { type: 'mockup:pan', dx, dy } (the editor pans its stage) and selects nothing. Only messages from
// the parent count. UMD: module.exports in Node, window.MockupInspector in the browser.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.MockupInspector = api;
    api.install(root);
  }
})(typeof window !== 'undefined' ? window : null, () => {
  const MAX_HTML = 300;
  const MAX_TEXT = 200;
  const DEPTH = 4; // ancestors kept in the selector
  const PAN_START = 4; // pixels a press moves before it is a drag (#343), not a click

  // tag.class of one element (the first two classes)
  function part(el) {
    const tag = String(el.localName || el.tagName || '').toLowerCase();
    const cls = String(el.className && typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    return tag + cls.map((c) => `.${c}`).join('');
  }

  function selectorOf(el) {
    const parts = [];
    for (let n = el; n && parts.length < DEPTH; n = n.parentElement) {
      const tag = String(n.localName || '').toLowerCase();
      if (!tag || tag === 'html' || tag === 'body') break;
      parts.unshift(part(n));
    }
    return parts.join(' > ');
  }

  function describeElement(target) {
    const el = target?.closest ? target.closest('[data-mid]') : null;
    if (!el) return null;
    const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { x: 0, y: 0, width: 0, height: 0 };
    const attr = (k) => (el.getAttribute ? el.getAttribute(k) : null);
    return {
      mid: attr('data-mid'),
      selector: selectorOf(el),
      kit: attr('data-kit') || null,
      text: String(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT),
      box: [r.x ?? r.left ?? 0, r.y ?? r.top ?? 0, r.width ?? 0, r.height ?? 0].map((v) => Math.round(Number(v) || 0)),
      html: String(el.outerHTML || '').slice(0, MAX_HTML),
    };
  }

  // #835 Compare: the changed elements carry data-testid="mockup-changed" and an outline; #345 the Kit drawer's
  // pick replaces the previous outlines (an empty list clears them)
  function highlight(doc, mids) {
    for (const el of doc.querySelectorAll?.('[data-testid="mockup-changed"]') || []) {
      el.removeAttribute('data-testid');
      el.style.outline = '';
      el.style.outlineOffset = '';
    }
    for (const mid of Array.isArray(mids) ? mids : []) {
      const el = doc.querySelector(`[data-mid="${String(mid).replace(/[^\w-]/g, '')}"]`);
      if (!el) continue;
      el.setAttribute('data-testid', 'mockup-changed');
      el.style.outline = '2px solid #f59e0b';
      el.style.outlineOffset = '2px';
    }
  }

  // a click the page itself may handle in Interact mode: an in-page link (#id), a label, a radio or checkbox,
  // a <summary>; not a link to another address nor a submit button
  function inPage(target) {
    const el = target?.closest ? target : target?.parentElement;
    if (!el?.closest) return false;
    if (el.closest('button[type="submit"], input[type="submit"]')) return false;
    const link = el.closest('a[href]');
    if (link) return /^#[\w-]+$/.test(link.getAttribute('href') || '');
    return !!el.closest('label, summary, input[type="radio"], input[type="checkbox"]');
  }

  // inside a frame only: a click selects (and does not follow links or submit forms); in Interact mode
  // (#835, { type: 'mockup:mode', mode: 'interact' } from the editor) it posts mockup:navigate instead
  function install(win) {
    let parent = null;
    try { parent = win.parent; } catch { return false; }
    if (!parent || parent === win || !win.document?.addEventListener) return false;
    let mode = 'select';
    win.addEventListener?.('message', (e) => {
      if (e.source !== parent) return;
      if (e.data?.type === 'mockup:mode') mode = e.data.mode === 'interact' ? 'interact' : 'select';
      if (e.data?.type === 'mockup:highlight') highlight(win.document, e.data.mids);
    });
    // #343 a drag on the screen (past PAN_START pixels, so a click still selects) pans the editor's stage:
    // { type: 'mockup:pan', dx, dy } in screen pixels (screenX / screenY: the frame itself moves as it pans);
    // the click that ends a drag selects nothing
    let drag = null;
    let dragged = false;
    win.document.addEventListener('pointerdown', (e) => {
      dragged = false;
      drag = e.button === 0 || e.button === 1 ? { x: Number(e.screenX) || 0, y: Number(e.screenY) || 0, moving: false } : null;
    }, true);
    win.document.addEventListener('pointermove', (e) => {
      if (!drag) return;
      // released outside the canvas: the pointerup never came; the pointer is back with no button pressed
      if (e.buttons === 0) { drag = null; return; }
      const x = Number(e.screenX) || 0;
      const y = Number(e.screenY) || 0;
      if (!drag.moving && Math.hypot(x - drag.x, y - drag.y) < PAN_START) return;
      drag.moving = true;
      dragged = true;
      parent.postMessage({ type: 'mockup:pan', dx: x - drag.x, dy: y - drag.y }, '*');
      drag.x = x;
      drag.y = y;
    }, true);
    const endDrag = () => { drag = null; };
    win.document.addEventListener('pointerup', endDrag, true);
    win.document.addEventListener('pointercancel', endDrag, true);
    win.document.addEventListener('click', (e) => {
      if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); return; }
      const d = describeElement(e.target);
      if (!d) return;
      // Interact mode: the screen behaves as a page inside itself (an in-page link to an #id, a radio, a
      // checkbox, a <details>, a label: what CSS-only tabs and sections use), and the flow still decides a
      // jump to another screen; a link elsewhere or a form submit stays stopped (the frame never leaves the screen)
      if (mode === 'interact') {
        parent.postMessage({ type: 'mockup:navigate', mid: d.mid }, '*');
        if (!inPage(e.target)) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      // Shift (or Ctrl/⌘) adds the element to the selection instead of replacing it
      parent.postMessage({ type: 'mockup:select', ...d, add: !!(e.shiftKey || e.ctrlKey || e.metaKey) }, '*');
    }, true);
    return true;
  }

  return { describeElement, install };
});
