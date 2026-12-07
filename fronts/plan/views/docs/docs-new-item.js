/* global api, $, esc, t, confirmDialog, errMsg */
// #319 Documents screen (views/docs/docs.js): the New item composer on top of the list (frozen mockup
// documentos-proposta@2026-12-06), in three moments drawn into #docs-new-item (data-moment):
// - idea: "What is the idea?" with one large box, three example chips that fill it, the title suggested from the idea
//   (#363 a few words summing it up, suggest(); editable) with its dated folder under it (<folder>/<today>-<slug>/, DocModel.localDay/itemName), where to start
//   (Intent recommended, Spec, Plan) with one line about the chosen one, "+ Reference screen" (a later phase, disabled)
//   and "Several writers" (write-doc's Arena mode, #648: writers "3", 2 to 5 once on), the estimate (time and cost) of the chosen
//   start and the button that names what it does, disabled without an idea;
// - writing: the write-doc run's four steps (reading the code once its `evidence` step finished, the problem while it
//   drafts, the result, the open decisions), a progress bar and Stop (confirmDialog, runs:stop); the screen stays
//   usable and the new item is pinned first in the list (pinned());
// - ready: at the run's edit gate, the title, the time it took, the open decisions the draft recommends, "Open and
//   review" (the editor, at the gate) and "New item" (back to the idea).
// Start goes through docs.js's runWriter (hooks.start), the list is read again (hooks.changed), the editor opens
// with hooks.open. Uses app.js globals (api, $, esc, t, confirmDialog, errMsg), DocModel and I18n. Browser:
// window.DocsNewItem.
(() => {
  const STARTS = ['intent', 'spec', 'plan'];
  // #648 Several writers: write-doc's Arena mode, two to five writers (three by default, as the old side panel)
  const WRITER_COUNTS = ['2', '3', '4', '5'];
  const SEVERAL_WRITERS = '3';
  // a first draft's time (minutes) and cost (US$) per start (spec.md, Points of attention › Cost)
  const ESTIMATES = { intent: [2, 3, 0.3, 1], spec: [4, 6, 1, 3], plan: [3, 5, 0.5, 2] };
  // write-doc has no progress finer than its steps: scope/evidence → reading the code, draft → the problem, the draft
  // finished → the result done and the open decisions current, the edit gate → moment 3
  const STEPS = ['reading', 'problem', 'result', 'decisions'];
  const CHIPS = [1, 2, 3];
  const ended = (type) => (window.DocsList?.RUN_ENDED || []).includes(type);
  // the composer's state: moment, the idea and title typed, the start chosen, the run it follows
  const c = { moment: 'idea', idea: '', title: '', titleEdited: false, start: 'intent', writers: false, writerCount: SEVERAL_WRITERS, busy: false, error: '', runId: null, item: null, doc: 'intent', step: 0, startedAt: 0, took: 0, decisions: null, early: [] };
  let hooks = { start: async () => null, changed: async () => {}, open: async () => {}, folder: () => 'docs/work', items: () => [] };

  const root = () => $('#docs-new-item');
  const model = () => window.DocModel;
  const word = (doc) => t(`docs.start_${doc}`);

  // #363 the title suggested from the idea sums it up: its first clause without the "I want to…" / "Quero…" opening,
  // six words at most, cut at a word boundary and never ending in a preposition, an article or a conjunction
  // (English and Portuguese, the languages the owner writes ideas in), capitalised
  const TITLE_WORDS = 6;
  const OPENING = /^(?:(?:eu|n[oó]s|i|we)\s+)?(?:quero|queria|queremos|gostaria\s+de|gostar[ií]amos\s+de|preciso|precisamos|vamos|want\s+to|would\s+like\s+to|need\s+to)\s+|^(?:i'd|we'd)\s+like\s+to\s+|^let'?s\s+/i;
  const LEADING = new Set('de que that to'.split(' '));
  const DANGLING = new Set(('a à ao aos as às até cada com como da das de do dos e em entre essa esse esta este isso meu meus minha minhas na nas no nos '
    + 'nossa nosso num numa o onde os ou para pela pelas pelo pelos por pra pro que se sem seu seus sobre sua suas um uma '
    + 'about all an and as at but by each every for from how if in into its my of on onto or our over so some than that the '
    + 'their these this those to when where which with your').split(' '));
  const key = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function suggest(idea) {
    const clause = String(idea || '').trim().split(/[.,;:!?\n]/)[0].trim();
    let words = clause.replace(OPENING, '').split(/\s+/).filter(Boolean);
    while (words.length > 1 && LEADING.has(key(words[0]))) words.shift();
    words = words.slice(0, TITLE_WORDS);
    while (words.length > 1 && DANGLING.has(key(words.at(-1)))) words.pop();
    const title = (words.length ? words : clause.split(/\s+/).slice(0, TITLE_WORDS)).join(' ');
    return title ? title[0].toUpperCase() + title.slice(1) : '';
  }
  const title = () => (c.titleEdited ? c.title : suggest(c.idea)).trim();
  const folder = () => `${String(hooks.folder() || 'docs/work').replace(/\/+$/, '')}/${model().localDay()}-${model().itemName(title())}/`;
  const cost = (usd) => window.I18n?.formatCost ? window.I18n.formatCost(usd) : `$${usd.toFixed(2)}`;
  function estimate(doc) {
    const [min, max, low, high] = ESTIMATES[doc] || ESTIMATES.intent;
    return t('docs.new_estimate', { time: t('docs.new_minutes', { min, max }), cost: `${cost(low)}–${cost(high)}` });
  }
  const writersLabel = () => t(c.writers ? 'docs.new_writers_on' : 'docs.new_writers_off');

  function ideaHtml() {
    const start = (doc) => `
            <button type="button" role="radio" class="docs-new-start-choice${c.start === doc ? ' active' : ''}" aria-checked="${c.start === doc}" data-testid="docs-new-start-${doc}" data-docs-start="${doc}">${word(doc)}<small>${t(`docs.start_${doc}_note`)}</small></button>`;
    return `
        <div class="docs-new-head">
          <h2 id="docs-new-heading">${t('docs.new_what_is_the_idea')}</h2>
          <span class="muted small docs-new-hint">${t('docs.new_idea_help')}</span>
        </div>
        <label class="sr-only" for="docs-new-idea">${t('docs.new_the_idea')}</label>
        <textarea id="docs-new-idea" data-testid="docs-new-idea" rows="3" maxlength="2000" placeholder="${esc(t('docs.new_idea_placeholder'))}">${esc(c.idea)}</textarea>
        <div class="docs-new-chips">${CHIPS.map((n) => `<button type="button" class="docs-new-chip" data-testid="docs-new-chip" data-idea="${esc(t(`docs.new_chip_${n}`))}">${esc(t(`docs.new_chip_${n}`))}</button>`).join('')}</div>
        <div class="docs-new-grid">
          <div class="docs-new-field">
            <label class="docs-new-label" for="docs-new-title">${t('docs.new_title')} <span class="muted">· ${t('docs.new_suggested')}</span></label>
            <input type="text" id="docs-new-title" data-testid="docs-new-title" maxlength="200" autocomplete="off" value="${esc(title())}" />
            <span id="docs-new-folder" class="mono muted small docs-new-folder" data-testid="docs-new-folder">${esc(folder())}</span>
          </div>
          <div class="docs-new-field">
            <span class="docs-new-label" id="docs-new-where">${t('docs.new_where_to_start')}</span>
            <div class="docs-new-starts" role="radiogroup" aria-labelledby="docs-new-where">${STARTS.map(start).join('')}</div>
            <span id="docs-new-start-help" class="muted small" data-testid="docs-new-start-help">${t(`docs.start_${c.start}_help`)}</span>
          </div>
        </div>
        <p id="docs-new-error" class="error small" role="alert">${esc(c.error)}</p>
        <div class="docs-new-foot">
          <div class="docs-new-extras">
            <button type="button" id="docs-new-screen-add" class="btn" data-testid="docs-new-screen-add" disabled title="${esc(t('docs.later_phase'))}">${t('docs.new_reference_screen')}</button>
            <button type="button" id="docs-new-writers" class="btn" data-testid="docs-new-writers" aria-pressed="${c.writers}" title="${esc(t('docs.several_writers_help'))}">${writersLabel()}</button>
            ${c.writers ? `<div class="seg sm" role="radiogroup" aria-label="${esc(t('docs.new_writers_count'))}" data-testid="docs-new-writer-count">${WRITER_COUNTS.map((n) => `<button type="button" role="radio" class="${c.writerCount === n ? 'active' : ''}" aria-checked="${c.writerCount === n}" data-writer-count="${n}">${n}</button>`).join('')}</div>` : ''}
          </div>
          <div class="docs-new-go">
            <span id="docs-new-estimate" class="docs-new-estimate" data-testid="docs-new-estimate">${esc(estimate(c.start))}</span>
            <button type="button" id="docs-new-start" class="btn primary docs-new-big" data-testid="docs-new-start"${c.idea.trim() && !c.busy ? '' : ' disabled'}>${t(`docs.new_write_${c.start}`)}</button>
          </div>
        </div>`;
  }

  function writingHtml() {
    const status = (i) => (i < c.step ? 'done' : i === c.step ? 'current' : 'pending');
    const pct = Math.round((c.step / STEPS.length) * 100);
    return `
        <div class="docs-new-row">
          <div class="docs-new-what">
            <p class="docs-new-eyebrow">${t(`docs.new_writing_${c.doc}`)}</p>
            <h2 class="docs-new-name" title="${esc(c.title)}">${esc(c.title)}</h2>
          </div>
          <button type="button" id="docs-new-stop" class="btn" data-testid="docs-new-stop">${t('docs.stop')}</button>
        </div>
        <div class="docs-new-bar" role="progressbar" aria-label="${esc(t(`docs.new_writing_${c.doc}`))}" aria-valuemin="0" aria-valuemax="${STEPS.length}" aria-valuenow="${c.step}"><i style="width:${pct}%"></i></div>
        <ol class="docs-new-steps">${STEPS.map((s, i) => `
          <li class="docs-new-step ${status(i)}" data-testid="docs-new-step" data-status="${status(i)}"><span class="docs-new-dot" aria-hidden="true">${status(i) === 'done' ? '✓' : i + 1}</span><span>${t(`docs.new_step_${s}`)}<span class="sr-only"> · ${t(`docs.new_step_${status(i)}`)}</span></span></li>`).join('')}</ol>
        <p id="docs-new-error" class="error small" role="alert">${esc(c.error)}</p>
        <p class="muted small docs-new-meanwhile">${t('docs.new_meanwhile')}</p>`;
  }

  function tookText(ms) {
    const total = Math.max(1, Math.round(ms / 1000));
    const min = Math.floor(total / 60);
    return min ? t('docs.new_took_min', { min, s: total % 60 }) : t('docs.new_took_s', { s: total });
  }

  function readyHtml() {
    const open = c.decisions === null ? '' : `<p class="muted docs-new-decisions">${t(c.decisions === 1 ? 'docs.new_decisions_one' : 'docs.new_decisions', { count: c.decisions })}</p>`;
    return `
        <div class="docs-new-row">
          <div class="docs-new-what">
            <p class="docs-new-eyebrow done">${t('docs.new_draft_ready', { took: tookText(c.took) })}</p>
            <h2 class="docs-new-name" title="${esc(c.title)}">${esc(c.title)}</h2>
            ${open}
          </div>
          <div class="docs-new-go">
            <button type="button" id="docs-new-open" class="btn primary docs-new-big" data-testid="docs-new-open">${t('docs.new_open_and_review')}</button>
            <button type="button" id="docs-new-again" class="btn docs-new-big" data-testid="docs-new-again">${t('docs.new_item')}</button>
          </div>
        </div>`;
  }

  // the moment drawn again (a moment change, the screen shown, the language)
  function render() {
    const el = root();
    if (!el) return;
    el.dataset.moment = c.moment;
    el.setAttribute('data-moment', c.moment);
    el.innerHTML = c.moment === 'writing' ? writingHtml() : c.moment === 'ready' ? readyHtml() : ideaHtml();
    if (c.moment === 'idea') sync();
  }

  // moment 1's live parts, kept in step with what is typed (the boxes are never drawn again while typing)
  function sync() {
    const set = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    const idea = $('#docs-new-idea');
    if (idea && idea.value !== c.idea) idea.value = c.idea;
    const box = $('#docs-new-title');
    if (box && !c.titleEdited && box.value !== title()) box.value = title(); // what the owner types stays as typed
    set('#docs-new-folder', folder());
    set('#docs-new-start-help', t(`docs.start_${c.start}_help`));
    set('#docs-new-estimate', estimate(c.start));
    set('#docs-new-error', c.error);
    const go = $('#docs-new-start');
    if (go) { go.textContent = t(`docs.new_write_${c.start}`); go.disabled = !c.idea.trim() || c.busy; }
    for (const doc of STARTS) {
      const b = document.querySelector(`#docs-new-item [data-docs-start="${doc}"]`);
      if (b && b.setAttribute) { b.setAttribute('aria-checked', String(c.start === doc)); b.classList?.toggle('active', c.start === doc); }
    }
    const w = $('#docs-new-writers');
    if (w) { w.setAttribute('aria-pressed', String(c.writers)); w.textContent = writersLabel(); }
  }

  function onInput(e) {
    const id = e.target?.id || e.target?.dataset?.testid;
    if (id === 'docs-new-idea') { c.idea = String(e.target.value || ''); c.error = ''; sync(); }
    if (id === 'docs-new-title') {
      c.title = String(e.target.value || '');
      c.titleEdited = !!c.title.trim(); // emptied: the suggestion again
      sync();
    }
  }

  function reset() {
    Object.assign(c, { moment: 'idea', idea: '', title: '', titleEdited: false, start: 'intent', writers: false, writerCount: SEVERAL_WRITERS, busy: false, error: '', runId: null, item: null, step: 0, took: 0, decisions: null, early: [] });
    render();
  }

  async function start() {
    const name = model().itemName(title());
    if (!c.idea.trim() || c.busy) return;
    if (!name) { c.error = t('docs.give_the_item_a_title'); sync(); return; }
    // #182 the folder is today's date and the name; an item of the same name, whatever its date, exists already
    if ((hooks.items() || []).some((it) => model().itemLabel(it.item) === name)) { c.error = t('docs.an_item_with_this_name_exists', { item: name }); sync(); return; }
    const req = { item: model().datedItem(name), doc: c.start, title: title(), prompt: c.idea.trim(), writers: c.writers ? c.writerCount : null };
    c.busy = true;
    c.error = '';
    c.early = [];
    sync();
    let out = null;
    try {
      out = await hooks.start(req);
    } catch (e) { c.error = errMsg(e); }
    c.busy = false;
    if (!out?.runId) { sync(); return; } // refused, or the owner kept an ended run's work
    Object.assign(c, { moment: 'writing', runId: out.runId, item: req.item, doc: req.doc, title: req.title, step: 0, startedAt: Date.now(), decisions: null });
    render();
    await hooks.changed();
    for (const ev of c.early.splice(0).filter((x) => x.run_id === c.runId)) await onRunEvent(ev);
  }

  async function stop() {
    if (!c.runId || !(await confirmDialog(t('docs.stop_the_run'), t('docs.stop_the_run_message'), t('docs.stop')))) return;
    c.error = '';
    try { await api.stopRun(c.runId); } catch (e) { c.error = errMsg(e); }
    render();
  }

  // the followed run's events: its steps, its draft, its edit gate (moment 3), its end (also once the draft is ready:
  // accepted or stopped from the card, the composer goes back to the idea and unpins the item)
  async function onRunEvent(ev) {
    if (!ev) return;
    if (c.busy && !c.runId) { c.early.push(ev); return; }
    if (!c.runId || ev.run_id !== c.runId) return;
    if (c.moment === 'ready' && ended(ev.type)) { reset(); await hooks.changed(ev.run_id); return; }
    if (c.moment !== 'writing') return;
    const before = c.step;
    if (ev.type === 'step.finished' && ev.step_id === 'evidence') c.step = Math.max(c.step, 1);
    else if (ev.type === 'step.started' && ev.step_id === 'draft') c.step = Math.max(c.step, 1);
    else if (ev.type === 'step.finished' && ev.step_id === 'draft') {
      c.step = Math.max(c.step, 3);
      const n = model().decisionCount(ev.output?.source_text);
      if (n !== null) c.decisions = n;
    } else if (ev.type === 'approval.requested' && ev.step_id === 'edit') {
      Object.assign(c, { moment: 'ready', took: Date.now() - c.startedAt });
      render();
      await hooks.changed();
      return;
    } else if (ended(ev.type)) {
      const runId = c.runId;
      reset();
      c.error = t('docs.new_writer_ended');
      sync();
      await hooks.changed(runId);
      return;
    }
    if (c.step !== before) render();
  }

  async function onClick(e) {
    const at = (sel) => e.target?.closest?.(sel) || null;
    const choice = at('[data-docs-start]');
    if (choice) { c.start = STARTS.includes(choice.dataset.docsStart) ? choice.dataset.docsStart : 'intent'; return sync(); }
    const chip = at('[data-idea]');
    if (chip) {
      c.idea = chip.dataset.idea || '';
      c.error = '';
      sync();
      return $('#docs-new-idea')?.focus?.();
    }
    // render() replaces the composer's markup: the keyboard focus goes back to the control just used
    if (at('#docs-new-writers')) { c.writers = !c.writers; render(); return $('#docs-new-writers')?.focus?.(); }
    const count = at('[data-writer-count]');
    if (count) {
      c.writerCount = WRITER_COUNTS.includes(count.dataset.writerCount) ? count.dataset.writerCount : SEVERAL_WRITERS;
      render();
      return $(`[data-writer-count="${c.writerCount}"]`)?.focus?.();
    }
    if (at('#docs-new-start')) return start();
    if (at('#docs-new-stop')) return stop();
    if (at('#docs-new-open')) {
      const { item, doc, runId } = c;
      reset();
      return hooks.open(item, doc, runId);
    }
    if (at('#docs-new-again')) { reset(); return $('#docs-new-idea')?.focus?.(); }
    return undefined;
  }

  // wires the composer once (docs.js's mount); `h` { start(req) → { runId }, changed(), open(item, doc, runId),
  // folder() the documents folder, items() the listed items }
  function mount(h) {
    hooks = { ...hooks, ...h };
    const el = root();
    if (!el) return;
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    api.onEvent?.((ev) => { onRunEvent(ev); });
    render();
  }

  window.DocsNewItem = {
    mount,
    onRunEvent,
    pinned: () => c.item,
    render,
  };
})();
