// @ts-check
/* global esc, t */
// The Mockups editor's floating toolbar and its canvas zoom (#343, canvas first; #360 laid out as the frozen frame
// Ca): one bar over the canvas (#mockups-toolbar, role toolbar) with the labelled segment Draw | Interact
// (data-mockups-mode="select" | "interact"; Interact keeps #mockup-interact), the labelled device sizes
// (data-mockup-frame, inside mockup-frames: Desktop 1440, Tablet 768, Phone 390), one zoom group (−, the value
// #mockups-zoom-label "Fit · N%" / "N%", +: data-mockups-zoom "out" | "in"; the value is a button,
// data-mockups-zoom-menu, opening #mockups-zoom-menu with Fit, 100%, 50%: data-mockups-zoom "fit" | "100" | "50")
// and Focus with its label (data-mockups-focus). Every button but the zoom value has an icon of the kit's set
// (packages/ui-kit/icons.js) and a title naming its shortcut (aria-keyshortcuts): V, I, 1/2/3, -, +, Shift+1,
// Shift+0, Shift+5, F; actionFor(keydown) turns a key into [action, value] for the editor. Panning is a drag on
// the canvas (wirePan), never a toolbar mode.
// The screen is drawn at its real size (the iframe's width and height: MockupModel.FRAMES' width / height) inside
// #mockup-frame-wrap, scaled by a CSS transform (transform-origin 0 0); #mockup-frame-sizer takes the scaled
// size, so the stage (#mockup-stage, mockups-canvas) scrolls only when the screen is larger than it. Fit is the
// largest whole percentage that shows the whole screen inside the stage's padding (PAD, the same as
// mockups.css's .mockup-stage padding). Above Fit a drag on the stage pans it (its own scrollLeft / scrollTop);
// over the screen itself the inspector relays the drag (mockup:pan, mockup-inspector.js), see pan().
// Used by mockup-editor.js at mount: window.MockupsToolbar = { markup, apply, setZoom, wirePan, pan, actionFor }.
(() => {
  // the stage's padding (mockups.css .mockup-stage): room for the toolbar above the screen; Focus mode
  // (.mockups-focus .mockup-stage) has no toolbar and a top padding of FOCUS_TOP
  const PAD = { top: 64, side: 24, bottom: 24 };
  const FOCUS_TOP = 24;
  const DEFAULT_HEIGHT = 900;
  const STEPS = [10, 25, 33, 50, 67, 75, 90, 100, 125, 150, 200];
  const icon = (name) => window.Icons.icon(name);

  // a frame's icon: MockupModel.FRAMES' `icon`, a kit icon's name (desktop for a frame without one)
  const frameIcon = (f) => f.icon || 'desktop';

  const frameOf = (ed) => window.MockupModel.FRAMES.find((f) => f.id === ed.frame) || window.MockupModel.FRAMES[0];

  // one button with its icon: named by its visible text (text: true, the label shown) or else by aria-label;
  // its title names the shortcut (title: what the tooltip says before it, the label by default)
  /** @param {{ label: string, keys: string, attrs?: string, iconName: string, text?: boolean, title?: string, cls?: string, pressed?: boolean | null }} opts */
  function tool({ label, keys, attrs = '', iconName, text = false, title = label, cls = 'mockups-tool', pressed = null }) {
    const named = text ? '' : ` aria-label="${esc(label)}"`;
    const press = pressed === null ? '' : ` aria-pressed="${pressed}"`;
    return `<button type="button" class="${cls}${pressed ? ' active' : ''}"${named} title="${esc(`${title} (${keys})`)}" aria-keyshortcuts="${esc(keys)}"${press} ${attrs}>${icon(iconName)}${text ? `<span>${esc(label)}</span>` : ''}</button>`;
  }

  // #360 the layout of the frozen frame Ca (craftorio-docs assets/issues/mockups-redesign/Ca.dc.html): two
  // labelled segments (ui-kit .seg, the active one filled), one zoom group whose value opens its menu, Focus
  // with its label
  function markup(ed) {
    const frames = window.MockupModel.FRAMES.map((f, i) => tool({
      label: f.label, title: `${f.label} ${f.width}`, keys: String(i + 1), iconName: frameIcon(f), text: true, cls: 'mockups-seg-btn',
      attrs: `data-mockup-frame="${esc(f.id)}"`, pressed: f.id === ed.frame,
    })).join('');
    const menuItem = (value, label, keys, iconName) => tool({ label, keys, iconName, text: true, cls: 'mockups-zoom-item', attrs: `role="menuitem" data-mockups-zoom="${value}"` });
    return `
      <div id="mockups-toolbar" class="mockups-toolbar" role="toolbar" aria-label="${esc(t('mockups.canvas_tools'))}" data-testid="mockups-toolbar">
        <div class="seg mockups-seg" role="group" aria-label="${esc(t('mockups.draw'))} / ${esc(t('mockups.interact'))}">
          ${tool({ label: t('mockups.draw'), keys: 'V', iconName: 'pointer', text: true, cls: 'mockups-seg-btn', attrs: 'data-mockups-mode="select"', pressed: ed.mode !== 'interact' })}
          ${tool({ label: t('mockups.interact'), keys: 'I', iconName: 'play', text: true, cls: 'mockups-seg-btn', attrs: 'id="mockup-interact" data-testid="mockup-interact" data-mockup-interact data-mockups-mode="interact"', pressed: ed.mode === 'interact' })}
        </div>
        <div class="seg mockups-seg" role="group" aria-label="${esc(t('mockups.frame'))}" data-testid="mockup-frames">${frames}</div>
        <div class="seg mockups-zoom" role="group" aria-label="${esc(t('mockups.zoom'))}">
          ${tool({ label: t('mockups.zoom_out'), keys: '-', iconName: 'zoom-out', attrs: 'data-mockups-zoom="out"' })}
          <button type="button" id="mockups-zoom-label" class="mockups-zoom-label" data-testid="mockups-zoom-label" data-mockups-zoom-menu aria-haspopup="menu" aria-expanded="false" aria-controls="mockups-zoom-menu" title="${esc(t('mockups.zoom_menu'))}"></button>
          ${tool({ label: t('mockups.zoom_in'), keys: '+', iconName: 'zoom-in', attrs: 'data-mockups-zoom="in"' })}
          <div id="mockups-zoom-menu" class="mockups-popover mockups-zoom-menu hidden" role="menu" aria-label="${esc(t('mockups.zoom'))}" data-testid="mockups-zoom-menu">
            ${menuItem('fit', t('mockups.zoom_fit_short'), 'Shift+1', 'fit')}
            ${menuItem('100', '100%', 'Shift+0', 'zoom')}
            ${menuItem('50', '50%', 'Shift+5', 'zoom')}
          </div>
        </div>
        ${tool({ label: t('mockups.focus'), keys: 'F', iconName: 'focus', text: true, cls: 'mockups-tool mockups-tool-text', attrs: 'data-mockups-focus' })}
      </div>`;
  }

  // the largest whole percentage that shows the whole screen inside the stage (100 before the stage is laid out)
  function fitPct(stage, width, height, focus) {
    const w = Number(stage?.clientWidth) || 0;
    const h = Number(stage?.clientHeight) || 0;
    if (!w) return 100;
    const byWidth = (w - 2 * PAD.side) / width;
    const byHeight = h ? (h - (focus ? FOCUS_TOP : PAD.top) - PAD.bottom) / height : byWidth;
    return Math.max(5, Math.floor(Math.min(byWidth, byHeight) * 100));
  }

  // draws the screen at the chosen zoom: its real size, the scale, the sizer, the label and the pressed states
  function apply(ed, q) {
    const f = frameOf(ed);
    const height = f.height || DEFAULT_HEIGHT;
    const stage = q('#mockup-stage');
    const canvas = q('#mockup-canvas');
    if (canvas) canvas.style.height = `${height}px`;
    ed.fitPct = fitPct(stage, f.width, height, !!ed.focus);
    const pct = ed.zoom === 'fit' ? ed.fitPct : Number(ed.zoom) || 100;
    const wrap = q('#mockup-frame-wrap');
    if (wrap) wrap.style.transform = `scale(${pct / 100})`;
    const sizer = q('#mockup-frame-sizer');
    if (sizer) { sizer.style.width = `${Math.round((f.width * pct) / 100)}px`; sizer.style.height = `${Math.round((height * pct) / 100)}px`; }
    const label = q('#mockups-zoom-label');
    if (label) label.textContent = ed.zoom === 'fit' ? t('mockups.zoom_fit', { pct }) : `${pct}%`;
    stage?.classList.toggle('mockups-pannable', pct > ed.fitPct);
    ed.root?.querySelectorAll('[data-mockups-mode]').forEach((b) => {
      const on = b.dataset.mockupsMode === (ed.mode === 'interact' ? 'interact' : 'select');
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // 'fit' | '100' | '50' | 'out' | 'in' (a step of STEPS from the zoom shown)
  function setZoom(ed, q, value) {
    const now = ed.zoom === 'fit' ? ed.fitPct || 100 : Number(ed.zoom) || 100;
    if (value === 'fit') ed.zoom = 'fit';
    else if (value === 'out') ed.zoom = [...STEPS].reverse().find((s) => s < now) ?? STEPS[0];
    else if (value === 'in') ed.zoom = STEPS.find((s) => s > now) ?? STEPS[STEPS.length - 1];
    else if (Number(value) > 0) ed.zoom = Number(value);
    apply(ed, q);
  }

  // moves the stage's own scroll by a drag of (dx, dy) screen pixels (the window never scrolls sideways)
  function pan(stage, dx, dy) {
    if (!stage) return;
    stage.scrollLeft = (Number(stage.scrollLeft) || 0) - (Number(dx) || 0);
    stage.scrollTop = (Number(stage.scrollTop) || 0) - (Number(dy) || 0);
  }

  // a drag on the stage around the screen pans it; a press on a control or the screen (the iframe) does not
  function wirePan(stage) {
    if (!stage?.addEventListener) return;
    let drag = null;
    // a release outside the stage (another panel, another window) ends the drag too: the window's pointerup
    // while dragging, or a move with no button pressed when the pointer comes back
    const end = (e) => {
      if (!drag) return;
      drag = null;
      window.removeEventListener?.('pointerup', end);
      stage.releasePointerCapture?.(e.pointerId);
      stage.classList.remove('mockups-panning');
    };
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      if (e.target?.closest?.('button, a, input, select, textarea, iframe, .mockup-compare, .mockup-designer')) return;
      drag = { x: e.clientX, y: e.clientY, left: Number(stage.scrollLeft) || 0, top: Number(stage.scrollTop) || 0 };
      stage.setPointerCapture?.(e.pointerId);
      stage.classList.add('mockups-panning');
      window.addEventListener?.('pointerup', end);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (e.buttons === 0) { end(e); return; }
      stage.scrollLeft = drag.left - (e.clientX - drag.x);
      stage.scrollTop = drag.top - (e.clientY - drag.y);
    });
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
  }

  // a keydown → [action, value] for the editor, or null (typing and Ctrl / ⌘ / Alt combinations never count)
  // Shift + a digit (by its code, or the US layout's character) and the plain keys
  const SHIFT_KEYS = { Digit1: ['zoom', 'fit'], '!': ['zoom', 'fit'], Digit0: ['zoom', '100'], ')': ['zoom', '100'], Digit5: ['zoom', '50'], '%': ['zoom', '50'] };
  const KEYS = { '-': ['zoom', 'out'], _: ['zoom', 'out'], '+': ['zoom', 'in'], '=': ['zoom', 'in'], v: ['mode', 'select'], i: ['mode', 'interact'], f: ['focus'] };
  function actionFor(e) {
    if (!e || e.ctrlKey || e.metaKey || e.altKey) return null;
    const k = String(e.key || '');
    if (e.shiftKey) {
      const shifted = SHIFT_KEYS[String(e.code || '')] || SHIFT_KEYS[k];
      if (shifted) return shifted;
    }
    if (/^[1-3]$/.test(k)) return ['frame', window.MockupModel.FRAMES[Number(k) - 1]?.id];
    return KEYS[k.toLowerCase()] || null;
  }

  window.MockupsToolbar = {
    actionFor,
    apply,
    markup,
    pan,
    setZoom,
    wirePan,
  };
})();
