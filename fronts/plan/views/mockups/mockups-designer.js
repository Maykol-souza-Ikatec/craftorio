// @ts-check
// The Mockups editor's designer as a drawer (#344, design frames Cd chat open, Ce drawing, Cf failed; the writer
// drawer of #328 is the same pattern): the designer's moments, its request queue and the versions strip, apart
// from mockup-editor.js (which wires them; the drawers' markup is mockups-shell.js'). Pure but for the markup
// helpers, which take the page's window.Icons.
// - drawingText({ version, elapsedMs, usualMs? }) → "Drawing v3 · 1:05 · usually takes ~2 min" (elapsed m:ss,
//   RunProgress.clockText; usual "~N s" under a minute, else "~N min"; left out when unknown: undefined, null, 0).
// - versionChip({ current, drawing?, failed? }) → the canvas chip: "v3 on its way · you are seeing v2" while
//   drawing, "v3 failed · v2 kept" after a failure, '' otherwise (`current` the version shown).
// - failedText({ current, reason? }) → what failed in words: the version that failed, the reason, the one kept.
// - usualMs(history) → how long a turn usually takes: the median of the chat's measured turns (an owner's entry
//   `at` → the designer's answer `at`, mockups.appendChat), else TYPICAL_TURN_MS (assumed: frame Cd's "~1 min").
// - createQueue({ send, onChange? }) → { submit, queued, flush, remove, busy }: submit sends at once (true) unless a
//   turn is in flight, then the text waits (false); once the turn ends well the queue goes in ONE send (its texts
//   joined by a blank line); after a failed turn it waits for Try again (flush is a no-op when empty or busy).
// - queueHtml(texts) → the drawer's queue (mockups-designer-queue's content: "In the queue · 2 requests", a row
//   each with its remove button); versionCardsHtml(versions) / variantsHtml(variants, variant) / compareHtml(on)
//   → the versions strip's content (mockups-version cards in a row, the variants, Compare as a toggle: "Close
//   compare" while on); compareBoxHtml({ older, newer, changed, url }) → Compare's two versions side by side.
// - createDrawer(ed, hooks) → { send, retryTurn, renderMoment, momentText, queue, state }: the editor's drawer wiring
//   (Send through the queue, one turn at a time in ed.turn, the moment, the chip and the queue drawn).
// Browser: window.MockupsDesigner; Node: module.exports.
(function (root) {
  const node = typeof module === 'object' && module.exports;
  /** @type {(key: string, params?: any) => string} */
  const t = (key, params) => (node ? require('@craftorio/shared/i18n') : root.I18n)?.t(key, params) ?? key;
  /** @type {(ms: number) => string} */
  const clockText = (ms) => (node ? require('@craftorio/shared/run-progress-model') : root.RunProgress).clockText(ms);
  const esc = (/** @type {unknown} */ s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (/** @type {string} */ name) => root.Icons?.icon?.(name) || '';

  // assumed: a chat turn of the designer usually takes about a minute (design frame Cd) until the chat measures one
  const TYPICAL_TURN_MS = 60000;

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
    if (!turns.length) return TYPICAL_TURN_MS;
    turns.sort((x, y) => x - y);
    return turns[Math.floor(turns.length / 2)];
  }

  /** @param {{ send: (text: string) => any, onChange?: () => void }} o */
  function createQueue({ send, onChange }) {
    /** @type {string[]} */
    let items = [];
    let inFlight = false;
    const changed = () => { try { onChange?.(); } catch (e) { console.error(e); } };
    function run(/** @type {string} */ text) {
      inFlight = true;
      let out;
      try { out = Promise.resolve(send(text)); } catch (e) { out = Promise.reject(e); }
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
      const text = items.join('\n\n');
      items = [];
      return run(text);
    }
    return {
      submit(/** @type {string} */ text) {
        if (inFlight) { items.push(String(text)); changed(); return false; }
        run(String(text));
        return true;
      },
      queued: () => items.slice(),
      flush,
      remove(/** @type {number} */ i) { items.splice(i, 1); changed(); },
      busy: () => inFlight,
    };
  }

  /**
   * The drawer's wiring for mockup-editor.js: Send goes through the queue and answers at once (the chat stays
   * writable), one turn at a time (ed.turn: { version, startedAt, message } on its way, { failed, error, message,
   * refs } after a failure); the moment line, the canvas chip and the queue drawn from ed.turn or ed.designer.
   * @param {any} ed the editor's state (mockup-editor.js `ed`)
   * @param {{ q: (sel: string) => any, sendChat: (text: string, selection: any[], refs: any[]) => Promise<any>,
   *   saveRef: (dataUrl: string, ext: string) => Promise<any>, loaded: (out: any) => Promise<any>, redraw: () => void,
   *   retryScreen: () => void, errText: (e: unknown) => string }} h
   */
  function createDrawer(ed, h) {
    const state = () => ed.turn || ed.designer;
    const startedMs = (/** @type {any} */ d) => (typeof d.startedAt === 'number' ? d.startedAt : Date.parse(d.startedAt || ''));
    const momentText = (/** @type {any} */ d) => drawingText({ version: ed.versions.length + 1, elapsedMs: Math.max(0, Date.now() - (startedMs(d) || Date.now())), usualMs: usualMs(ed.history) });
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
        line.innerHTML = !d ? '' : d.failed ? `${icon('alert')}<span>${esc(failedText({ current, reason: d.error }))}</span>`
          : `<span class="spinner" aria-hidden="true"></span><span>${esc(momentText(d))}</span>`;
      }
      const box = h.q('#mockups-designer-queue');
      if (box) {
        const texts = queue.queued();
        box.classList.toggle('hidden', !texts.length);
        box.innerHTML = queueHtml(texts);
      }
    }
    // one designer turn: the canvas keeps the current version under its chip; a failure keeps it and says why
    async function runTurn(/** @type {string} */ text) {
      const refs = ed.refs.splice(0);
      const selection = ed.selection;
      ed.turn = { version: ed.versions.length + 1, startedAt: Date.now(), message: text };
      ed.history = [...ed.history, { role: 'user', text, at: new Date().toISOString() }];
      ed.selection = [];
      h.redraw();
      try {
        const out = await h.sendChat(text, selection, refs);
        ed.turn = null;
        await h.loaded(out);
      } catch (e) {
        ed.turn = { failed: true, error: h.errText(e), message: text, refs };
        h.redraw();
        throw e;
      }
    }
    const queue = createQueue({ send: runTurn, onChange: () => h.redraw() });
    async function send(/** @type {string} */ text, /** @type {any[]} */ attachments) {
      for (const a of attachments || []) {
        if (!a?.dataUrl) continue;
        const ext = (/^data:image\/(\w+)/.exec(a.dataUrl) || [])[1] || 'png';
        ed.refs.push(await h.saveRef(a.dataUrl, ext));
      }
      queue.submit(text);
      return { ok: true, messages: ed.history };
    }
    // Try again: the failed turn's request again (its images too); a screen whose own run failed: retryScreen
    function retryTurn() {
      if (!ed.turn?.failed) { if (ed.designer?.failed) h.retryScreen(); return; }
      const { message, refs } = ed.turn;
      ed.turn = null;
      ed.refs.unshift(...(refs || []));
      queue.submit(message);
    }
    return { momentText, queue, renderMoment, retryTurn, send, state };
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
          ${i === 0 ? '' : `<button type="button" class="btn sm ghost" data-mockup-restore="${esc(v.commit)}">${icon('history')}<span>${esc(t('mockups.restore'))}</span></button>`}
          <button type="button" class="btn sm ghost" data-testid="mockup-attach" data-mockup-attach="${esc(v.commit)}" aria-label="${esc(t('mockups.attach_named', { commit: sha }))}">${icon('paperclip')}<span>${esc(t('mockups.attach'))}</span></button>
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
        <button type="button" class="btn sm ghost" data-testid="mockup-compare-close" data-mockup-compare-close>${icon('close')}<span>${esc(t('mockups.compare_close'))}</span></button>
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
    TYPICAL_TURN_MS,
    usualMs,
    variantsHtml,
    versionCardsHtml,
    versionChip,
  };
  if (node) module.exports = api;
  else root.MockupsDesigner = api;
})(typeof window !== 'undefined' ? window : globalThis);
