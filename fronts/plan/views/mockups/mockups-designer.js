// @ts-check
// The Mockups editor's designer as a drawer (#344, design frames Cd chat open, Ce drawing, Cf failed; the writer
// drawer of #328 is the same pattern): the designer's moments, its request queue and the versions strip, apart
// from mockup-editor.js (which wires them; the drawers' markup is mockups-shell.js'). Pure but for the markup
// helpers, which take the page's window.Icons.
// - drawingText({ version, elapsedMs, usualMs? }) → "Drawing v3 · 1:05 · usually takes ~2 min" (elapsed m:ss,
//   RunProgress.clockText; usual "~N s" under a minute, else "~N min"; left out when unknown: undefined, null, 0).
// - versionChip({ current, drawing?, failed? }) → the canvas chip: "v3 on its way · you are seeing v2" while
//   drawing, "v3 failed · v2 kept" after a failure, '' otherwise (`current` the version shown).
// - usualText(ms) → a usual duration in words ("45 s", "3 min"; the kit build's too, mockups-kit-drawer.js).
// - failedText({ current, reason? }) → what failed in words: the version that failed, the reason, the one kept.
// - usualMs(history) → how long a turn usually takes: the median of the chat's measured turns (an owner's entry
//   `at` → the designer's answer `at`, mockups.appendChat), else null (nothing measured: the moment leaves "usually" out).
// - createQueue({ send, onChange? }) → { submit, queued, flush, remove, clear, busy }: submit(text, selection?) sends
//   at once (true) unless a turn is in flight, then the request waits with its selection (false); once the turn
//   ends well the queue goes in ONE send (texts joined by a blank line, selections together); after a failed turn
//   it waits for Try again (flush is a no-op when empty or busy); clear empties it (another screen, unmount).
// - queueHtml(texts) → the drawer's queue (mockups-designer-queue's content: "In the queue · 2 requests", a row
//   each with its remove button); versionCardsHtml(versions) / variantsHtml(variants, variant) / compareHtml(on)
//   → the versions strip's content (mockups-version cards in a row, the variants, Compare as a toggle: "Close
//   compare" while on); compareBoxHtml({ older, newer, changed, url }) → Compare's two versions side by side.
// - createDrawer(ed, hooks) → { send, retryTurn, renderMoment, tickMoment, momentText, queue, state }: the editor's
//   drawer wiring (Send through the queue, one turn at a time in ed.turn, tied to its screen's slug and selection;
//   the moment, the chip and the queue drawn only when they change; tickMoment updates the elapsed time alone).
// Browser: window.MockupsDesigner; Node: module.exports.
(function (root) {
  const node = typeof module === 'object' && module.exports;
  /** @type {(key: string, params?: any) => string} */
  const t = (key, params) => (node ? require('@craftorio/shared/i18n') : root.I18n)?.t(key, params) ?? key;
  /** @type {(ms: number) => string} */
  const clockText = (ms) => (node ? require('@craftorio/shared/run-progress-model') : root.RunProgress).clockText(ms);
  const esc = (/** @type {unknown} */ s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (/** @type {string} */ name) => root.Icons?.icon?.(name) || '';

  function usualText(/** @type {number} */ ms) {
    const s = Math.round(ms / 1000);
    return s < 60 ? t('mockups.usual_seconds', { count: s }) : t('mockups.usual_minutes', { count: Math.round(s / 60) });
  }

  /** @param {{ version: number, elapsedMs: number, usualMs?: number | null }} o */
  function drawingText({ version, elapsedMs, usualMs }) {
    const moment = t('mockups.drawing_moment', { version, elapsed: clockText(elapsedMs) });
    return usualMs && usualMs > 0 ? t('mockups.drawing_usual', { moment, usual: usualText(usualMs) }) : moment;
  }

  /** @param {{ current: number, drawing?: boolean, failed?: boolean }} o */
  function versionChip({ current, drawing, failed }) {
    if (failed) return t('mockups.chip_failed', { next: current + 1, current });
    return drawing ? t('mockups.chip_incoming', { next: current + 1, current }) : '';
  }

  /** @param {{ current: number, reason?: string | null }} o */
  function failedText({ current, reason }) {
    const why = String(reason || '').trim().replace(/[.\s]+$/, '');
    return why
      ? t('mockups.designer_turn_failed_reason', { next: current + 1, current, reason: why })
      : t('mockups.designer_turn_failed', { next: current + 1, current });
  }

  /** @param {Array<{ role?: string, at?: string | number }>} history */
  function usualMs(history) {
    const list = Array.isArray(history) ? history : [];
    const turns = [];
    for (let i = 1; i < list.length; i += 1) {
      const [a, b] = [list[i - 1], list[i]];
      const ms = Date.parse(String(b?.at)) - Date.parse(String(a?.at));
      if (a?.role === 'user' && b?.role !== 'user' && ms >= 1000) turns.push(ms);
    }
    if (!turns.length) return null;
    turns.sort((x, y) => x - y);
    return turns[Math.floor(turns.length / 2)];
  }

  // a queued request's paragraph in a combined send: the elements it was asked about lead it ("[Header] Smaller title")
  function requestParagraph(/** @type {{ text: string, selection: any[] }} */ x) {
    const names = x.selection.map((s) => String(s?.text || s?.mid || '').trim()).filter(Boolean);
    return names.length ? `${names.map((n) => `[${n}]`).join(' ')} ${x.text}` : x.text;
  }

  /** @param {{ send: (text: string, selection: any[], refs: any[]) => any, onChange?: () => void }} o */
  function createQueue({ send, onChange }) {
    /** @type {Array<{ text: string, selection: any[], refs: any[] }>} */
    let items = [];
    let inFlight = false;
    const changed = () => { try { onChange?.(); } catch (e) { console.error(e); } };
    function run(/** @type {string} */ text, /** @type {any[]} */ selection, /** @type {any[]} */ refs) {
      inFlight = true;
      let out;
      try { out = Promise.resolve(send(text, selection, refs)); } catch (e) { out = Promise.reject(e); }
      changed();
      return out.then(() => true, () => false).then((ok) => {
        inFlight = false;
        changed();
        if (ok && items.length) return flush();
        return undefined;
      });
    }
    function flush() {
      if (!items.length || inFlight) return Promise.resolve();
      // the queued requests in one send: one paragraph each, led by the elements it was asked about (the designer
      // knows which is about which), all their elements and images together
      const text = items.length > 1 ? items.map(requestParagraph).join('\n\n') : items[0].text;
      const selection = items.flatMap((x) => x.selection);
      const refs = items.flatMap((x) => x.refs);
      items = [];
      return run(text, selection, refs);
    }
    return {
      // refs: the images pasted with this request; they travel with it (a cleared queue drops them too)
      submit(/** @type {string} */ text, /** @type {any[] | undefined} */ selection, /** @type {any[] | undefined} */ refs) {
        const sel = Array.isArray(selection) ? selection.slice() : [];
        const own = Array.isArray(refs) ? refs.slice() : [];
        if (inFlight) { items.push({ text: String(text), selection: sel, refs: own }); changed(); return false; }
        run(String(text), sel, own);
        return true;
      },
      queued: () => items.map((x) => x.text),
      flush,
      remove(/** @type {number} */ i) { items.splice(i, 1); changed(); },
      clear() { if (items.length) { items = []; changed(); } },
      busy: () => inFlight,
    };
  }

  /**
   * The drawer's wiring for mockup-editor.js: Send goes through the queue and answers at once (the chat stays
   * writable), one turn at a time (ed.turn: { version, startedAt, message } on its way, { failed, error, message,
   * refs } after a failure); the moment line, the canvas chip and the queue drawn from ed.turn or ed.designer.
   * @param {any} ed the editor's state (mockup-editor.js `ed`)
   * @param {{ q: (sel: string) => any, sendChat: (text: string, selection: any[], refs: any[], slug: string) => Promise<any>,
   *   saveRef: (dataUrl: string, ext: string) => Promise<any>, loaded: (out: any) => Promise<any>, redraw: () => void,
   *   retryScreen: () => void, errText: (e: unknown) => string }} h
   */
  function createDrawer(ed, h) {
    // a turn belongs to its screen (ed.turn.slug): another screen shows its own run's state, never this turn's
    const turn = () => (ed.turn && ed.turn.slug === ed.slug ? ed.turn : null);
    const state = () => turn() || ed.designer;
    const startedMs = (/** @type {any} */ d) => (typeof d.startedAt === 'number' ? d.startedAt : Date.parse(d.startedAt || ''));
    const momentText = (/** @type {any} */ d) => drawingText({ version: ed.versions.length + 1, elapsedMs: Math.max(0, Date.now() - (startedMs(d) || Date.now())), usualMs: usualMs(ed.history) });
    // what was last drawn in each box: a redraw with the same state leaves the box alone (focus, spinner, clicks)
    /** @type {Map<any, string>} */
    const drawn = new Map();
    const draw = (/** @type {any} */ el, /** @type {string} */ key, /** @type {() => string} */ html) => {
      if (drawn.get(el) === key) return;
      drawn.set(el, key);
      el.innerHTML = html();
    };
    // on a screen that has a version: the canvas chip, the drawer's moment and its queue
    function renderMoment() {
      const d = ed.versions.length ? state() : null;
      const current = ed.versions.length;
      const chip = h.q('#mockups-version-chip');
      if (chip) {
        chip.textContent = d ? versionChip({ current, drawing: !d.failed, failed: !!d.failed }) : '';
        chip.className = `badge mockups-version-chip ${d?.failed ? 'danger' : 'info'}${d ? '' : ' hidden'}`;
        chip.setAttribute('data-mockups-version-chip', d ? (d.failed ? 'failed' : 'incoming') : '');
      }
      const line = h.q('#mockups-designer-moment');
      if (line) {
        line.classList.toggle('hidden', !d);
        line.classList.toggle('error', !!d?.failed);
        line.setAttribute('role', d?.failed ? 'alert' : 'status');
        const why = d?.failed ? failedText({ current, reason: d.error }) : '';
        draw(line, !d ? '' : d.failed ? `failed:${why}` : `drawing:${current}`, () => (!d ? '' : d.failed
          ? `${icon('alert')}<span>${esc(why)}</span>`
          : `<span class="spinner" aria-hidden="true"></span><span data-mockups-moment-text>${esc(momentText(d))}</span>`));
        if (d && !d.failed) tickMoment();
      }
      const box = h.q('#mockups-designer-queue');
      if (box) {
        const texts = queue.queued();
        box.classList.toggle('hidden', !texts.length);
        draw(box, JSON.stringify(texts), () => queueHtml(texts));
      }
    }
    // the timer's redraw: only the moment's text (the elapsed time), nothing else is rebuilt
    function tickMoment() {
      const d = ed.versions.length ? state() : null;
      const span = d && !d.failed ? h.q('[data-mockups-moment-text]') : null;
      if (span) span.textContent = momentText(d);
    }
    // one designer turn on the screen it was asked on: the canvas keeps the current version under its chip; a
    // failure keeps it and says why; the turn keeps the elements it was asked about (Try again sends them again)
    async function runTurn(/** @type {string} */ text, /** @type {any[]} */ selection, /** @type {any[]} */ refs = []) {
      const slug = ed.slug;
      ed.turn = { version: ed.versions.length + 1, startedAt: Date.now(), message: text, selection, slug };
      ed.history = [...ed.history, { role: 'user', text, at: new Date().toISOString() }];
      h.redraw();
      try {
        const out = await h.sendChat(text, selection, refs, slug);
        if (ed.turn?.slug === slug) ed.turn = null;
        if (ed.slug === slug) await h.loaded(out);
        else h.redraw();
      } catch (e) {
        ed.turn = { failed: true, error: h.errText(e), message: text, selection, refs, slug };
        h.redraw();
        throw e;
      }
    }
    const queue = createQueue({ send: runTurn, onChange: () => h.redraw() });
    async function send(/** @type {string} */ text, /** @type {any[]} */ attachments) {
      // the images pasted with the request and the element selected when it was asked travel with it, queued or
      // not: a queue cleared on another screen drops them with it
      const refs = [];
      for (const a of attachments || []) {
        if (!a?.dataUrl) continue;
        const ext = (/^data:image\/(\w+)/.exec(a.dataUrl) || [])[1] || 'png';
        refs.push(await h.saveRef(a.dataUrl, ext));
      }
      const selection = ed.selection || [];
      ed.selection = [];
      queue.submit(text, selection, refs);
      return { ok: true, messages: ed.history };
    }
    // Try again: the failed turn's request again (its images and elements too); a screen whose own run failed:
    // retryScreen
    function retryTurn() {
      const failed = turn();
      if (!failed?.failed) { if (ed.designer?.failed) h.retryScreen(); return; }
      const { message, refs, selection } = failed;
      ed.turn = null;
      queue.submit(message, selection, refs);
    }
    return { momentText, queue, renderMoment, retryTurn, send, state, tickMoment };
  }

  // the drawer's queue: its title and one row per request with its remove button
  function queueHtml(/** @type {string[]} */ texts) {
    if (!texts.length) return '';
    const rows = texts.map((s, i) => `<li class="row mockups-queue-item"><span class="small mockups-queue-text" title="${esc(s)}">${esc(s)}</span><button type="button" class="btn sm ghost icon-btn" data-mockups-queue-remove="${i}" aria-label="${esc(t('mockups.queue_remove'))}" title="${esc(t('mockups.queue_remove'))}">${icon('close')}</button></li>`).join('');
    return `<p class="small mockups-queue-title">${icon('history')}<span>${esc(t('mockups.queue_title', { count: texts.length }))}</span></p><ul class="mockups-queue-list">${rows}</ul>`;
  }

  // the versions strip's cards, newest first: "v2 current", "v1" with Restore; each with Attach
  function versionCardsHtml(/** @type {Array<{ commit: string, message?: string }>} */ versions) {
    return versions.map((v, i) => {
      const sha = String(v.commit).slice(0, 7);
      return `<li class="mockups-version-card${i === 0 ? ' active' : ''}" data-testid="mockups-version">
        <span class="row mockups-version-name"><strong>v${versions.length - i}</strong>${i === 0 ? `<span class="badge neutral">${esc(t('mockups.current'))}</span>` : ''}<span class="mono small muted" title="${esc(v.commit)}">${esc(sha)}</span></span>
        <span class="small muted mockups-version-msg" title="${esc(v.message || '')}">${esc(v.message || '')}</span>
        <span class="row">
          ${i === 0 ? '' : `<button type="button" class="btn sm ghost btn-icon" data-mockup-restore="${esc(v.commit)}">${icon('history')}<span>${esc(t('mockups.restore'))}</span></button>`}
          <button type="button" class="btn sm ghost btn-icon" data-testid="mockup-attach" data-mockup-attach="${esc(v.commit)}" aria-label="${esc(t('mockups.attach_named', { commit: sha }))}">${icon('paperclip')}<span>${esc(t('mockups.attach'))}</span></button>
        </span>
      </li>`;
    }).join('');
  }

  // the strip's variants (the repository's branches), each a switch; none with a single variant
  function variantsHtml(/** @type {Array<{ name: string }>} */ variants, /** @type {string} */ variant) {
    if (variants.length < 2) return '';
    const chips = variants.map((v) => `<button type="button" class="badge neutral mono mockups-strip-variant${v.name === variant ? ' active' : ''}" data-mockup-variant="${esc(v.name)}" aria-pressed="${v.name === variant}">${esc(v.name)}</button>`).join('');
    return `${icon('branch')}<span class="muted">${esc(t('mockups.variants'))}</span>${chips}`;
  }

  // Compare's own content: a toggle of the strip ("Close compare" while on)
  const compareHtml = (/** @type {boolean} */ on) => `${icon(on ? 'close' : 'compare')}<span>${esc(t(on ? 'mockups.compare_close' : 'mockups.compare'))}</span>`;

  // Compare's mode (#835): the two latest versions side by side, the count of changed elements, Close compare
  /** @param {{ older: string, newer: string, changed: number, url: (commit: string) => string }} o */
  function compareBoxHtml({ older, newer, changed, url }) {
    const side = (/** @type {string} */ id, /** @type {string} */ commit, /** @type {string} */ label) => `
      <figure class="mockup-compare-side">
        <figcaption class="small"><span class="muted">${esc(label)}</span> <span class="mono">${esc(String(commit).slice(0, 7))}</span></figcaption>
        <iframe class="mockup-compare-frame" data-testid="${id}" sandbox="allow-scripts" title="${esc(`${label} ${String(commit).slice(0, 7)}`)}" src="${esc(url(commit))}"></iframe>
      </figure>`;
    return `
      <div class="row mockup-compare-head">
        <span class="badge ${changed ? 'warning' : 'neutral'}">${esc(t('mockups.compare_changed', { count: changed }))}</span>
        <span class="spacer"></span>
        <button type="button" class="btn sm ghost btn-icon" data-testid="mockup-compare-close" data-mockup-compare-close>${icon('close')}<span>${esc(t('mockups.compare_close'))}</span></button>
      </div>
      <div class="mockup-compare-sides">${side('mockup-compare-before', older, t('mockups.compare_before'))}${side('mockup-compare-after', newer, t('mockups.compare_after'))}</div>`;
  }

  const api = {
    compareBoxHtml,
    compareHtml,
    createDrawer,
    createQueue,
    drawingText,
    failedText,
    queueHtml,
    usualMs,
    usualText,
    variantsHtml,
    versionCardsHtml,
    versionChip,
  };
  if (node) module.exports = api;
  else root.MockupsDesigner = api;
})(typeof window !== 'undefined' ? window : globalThis);
