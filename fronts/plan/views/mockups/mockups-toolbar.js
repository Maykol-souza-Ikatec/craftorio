// @ts-check
/* global esc, t */
// The Mockups editor's floating toolbar and its canvas zoom (#343, canvas first): one bar over the canvas
// (#mockups-toolbar, role toolbar) with Draw | Interact (data-mockups-mode="select" | "interact"; Interact keeps
// #mockup-interact), the device sizes (data-mockup-frame, inside mockup-frames: Desktop 1440, Tablet 768, Phone
// 390), the zoom (−, the label #mockups-zoom-label "Fit · N%" / "N%", +, Fit, 100%, 50%: data-mockups-zoom
// "out" | "in" | "fit" | "100" | "50") and Focus (data-mockups-focus). Every button has an icon of the kit's set
// (packages/ui-kit/icons.js) and a title naming its shortcut (aria-keyshortcuts): V, I, 1/2/3, -, +, Shift+1,
// Shift+0, Shift+5, F; actionFor(keydown) turns a key into [action, value] for the editor.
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

  const frameOf = (ed) => window.MockupModel.FRAMES.find((f) => f.id === ed.frame) || window.MockupModel.FRAMES[0];

  // one icon button: its name (aria-label, or its visible text), its title with the shortcut
  /** @param {{ label: string, keys: string, attrs?: string, iconName: string, text?: string, pressed?: boolean | null }} opts */
  function tool({ label, keys, attrs = '', iconName, text = '', pressed = null }) {
    const named = text ? '' : ` aria-label="${esc(label)}"`;
    const press = pressed === null ? '' : ` aria-pressed="${pressed}"`;
    return `<button type="button" class="mockups-tool${text ? ' mockups-tool-text' : ''}${pressed ? ' active' : ''}"${named} title="${esc(`${label} (${keys})`)}" aria-keyshortcuts="${esc(keys)}"${press} ${attrs}>${icon(iconName)}${text ? `<span>${esc(text)}</span>` : ''}</button>`;
  }

  function markup(ed) {
    const frames = window.MockupModel.FRAMES.map((f, i) => tool({
      label: `${f.label} ${f.width}`, keys: String(i + 1), iconName: f.icon || 'desktop',
      attrs: `data-mockup-frame="${esc(f.id)}"`, pressed: f.id === ed.frame,
    })).join('');
    return `
      <div id="mockups-toolbar" class="mockups-toolbar" role="toolbar" aria-label="${esc(t('mockups.canvas_tools'))}" data-testid="mockups-toolbar">
        <div class="mockups-tool-group" role="group" aria-label="${esc(t('mockups.draw'))} / ${esc(t('mockups.interact'))}">
          ${tool({ label: t('mockups.draw'), keys: 'V', iconName: 'pointer', attrs: 'data-mockups-mode="select"', pressed: ed.mode !== 'interact' })}
          ${tool({ label: t('mockups.interact'), keys: 'I', iconName: 'hand', attrs: 'id="mockup-interact" data-testid="mockup-interact" data-mockup-interact data-mockups-mode="interact"', pressed: ed.mode === 'interact' })}
        </div>
        <div class="mockups-tool-group" role="group" aria-label="${esc(t('mockups.frame'))}" data-testid="mockup-frames">${frames}</div>
        <div class="mockups-tool-group" role="group" aria-label="${esc(t('mockups.zoom'))}">
          ${tool({ label: t('mockups.zoom_out'), keys: '-', iconName: 'zoom-out', attrs: 'data-mockups-zoom="out"' })}
          <span id="mockups-zoom-label" class="mockups-zoom-label mono" data-testid="mockups-zoom-label" aria-live="polite"></span>
          ${tool({ label: t('mockups.zoom_in'), keys: '+', iconName: 'zoom-in', attrs: 'data-mockups-zoom="in"' })}
          ${tool({ label: t('mockups.zoom_fit_short'), keys: 'Shift+1', iconName: 'fit', attrs: 'data-mockups-zoom="fit"' })}
          ${tool({ label: '100%', keys: 'Shift+0', iconName: 'zoom', text: '100%', attrs: 'data-mockups-zoom="100"' })}
          ${tool({ label: '50%', keys: 'Shift+5', iconName: 'zoom', text: '50%', attrs: 'data-mockups-zoom="50"' })}
        </div>
        <div class="mockups-tool-group">
          ${tool({ label: t('mockups.focus'), keys: 'F', iconName: 'focus', attrs: 'data-mockups-focus' })}
        </div>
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
