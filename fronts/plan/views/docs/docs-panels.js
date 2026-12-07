// Documents screen (#671, views/docs/docs.js): the markup of the panels the spec's mockups draw
// (craftorio-docs intents/2026-10-31-write-doc/images/): the editor's toolbar (mock-2), the review with its rubric checks
// and anchored notes (mock-4) and the sign-off gate (mock-5). Markup only, from the values docs.js
// passes (#319: the New item side panel became the composer of docs-new-item.js); #263 the toolbar's one highlighted
// primary action (data-docs-primary, the sign-off's Accept at the approval gate); the clicks are docs.js's (data-docs-*). #325 the editor's frame (editorHtml), its section list and links, the next step bar; #326 the section pane's change review box (docs-changes.js), each section's changes still to review and the bar's count. #329 the review keeps only its rubric checks (the verdict and the notes are docs-review.js's); an intent's or a spec's approval gate has no sign-off panel (gateAnswers: Back to editing, Stop and a collapsed Details), only a plan's keeps it (#331). Uses app.js globals (esc, t) and Select (select.js). Browser: window.DocsPanels.
(() => {
  // #322 a disabled control says what it waits for: ' disabled title="…"' ('' when enabled)
  const off = (why) => ` disabled title="${esc(why)}"`;
  // the reviewer's rubric checks ('' without any); #329 the score is the verdict and the open notes are listed apart,
  // pinned to their sections (docs-review.js, DocsReview)
  function review({ checks }) {
    if (!checks.length) return '';
    const result = (r) => {
      if (r === 'pass') return `<span class="docs-pill done">${t('docs.check_pass')}</span>`;
      if (r === 'note') return `<span class="docs-pill editing">${t('docs.check_note')}</span>`;
      return `<span class="docs-pill">${esc(r || '')}</span>`;
    };
    return `
      <div class="docs-section-head"><h3>${t('docs.review')}</h3></div>
      <ul class="docs-check-list">${checks.map((c) => `
        <li class="docs-check" data-testid="doc-review-check"><span class="docs-check-name" title="${esc(c.name)}">${esc(c.name)}</span>${result(c.result)}</li>`).join('')}</ul>`; // i18n-ignore
  }

  // #329 the approval gate of an intent or a spec without the sign-off panel over the document (frame C5a): the
  // accept is the next step bar's only filled button; Back to editing and Stop are secondary, the gate's message and
  // the front matter the accept writes (`from` → `to`) in a collapsed "Details"
  function gateAnswers({ from, to, message, wait }) {
    const today = new Date().toISOString().slice(0, 10);
    const fm = `status: ${esc(from || 'draft')} → <span class="docs-fm-new">${esc(to || '')}</span> · approver: ${t('docs.your_git_name')} · date: ${today}`; // i18n-ignore
    return `
      <details class="docs-gate-details" data-testid="doc-gate-details">
        <summary class="small muted">${t('docs.signoff_details')}</summary>
        ${message ? `<p class="muted small docs-gate-message" title="${esc(message)}">${esc(message)}</p>` : ''}
        <code class="docs-signoff-fm-line" data-testid="doc-signoff-frontmatter">${fm}</code>
      </details>
      <button type="button" class="btn ghost" data-testid="doc-gate-revise" data-docs-gate="revise"${wait}>${t('docs.back_to_editing')}</button>
      <button type="button" class="btn ghost" data-testid="doc-gate-cancel" data-docs-stop${wait}>${t('docs.stop')}</button>`; // i18n-ignore
  }

  // the sign-off panel: the review and unreviewed pills, the front matter the gate writes (`from` →
  // `to`), the next steps (nothing starts before their own click) and its three answers
  // the gate's words per document (intent, spec, #633 plan): its answer and the next steps
  const GATE = {
    intent: { accept: () => t('docs.accept_intent'), next: () => [[t('docs.write_the_spec'), t('docs.next_spec_help')]] },
    spec: {
      accept: () => t('docs.sign_off_spec'),
      next: () => [[t('docs.create_epic_and_phase_issues'), t('docs.next_issues_help')], [t('docs.start_the_build'), t('docs.next_build_help')]],
    },
    plan: { accept: () => t('docs.accept_plan'), next: () => [[t('docs.create_epic_and_phase_issues'), t('docs.next_plan_issues_help')], [t('docs.start_the_build'), t('docs.next_plan_build_help')]] },
  };

  // #331 `accept`: a plan's accept naming its issues and the roadmap stage (docs-signoff.js), else the gate's word.
  // #329 only a plan's approval gate keeps this panel (its issues' preview, #331); an intent's or a spec's is gateAnswers
  function signoff({ doc, file, from, to, score, open, pending, message, versions, wait, accept }) {
    const today = new Date().toISOString().slice(0, 10);
    const spec = doc === 'spec';
    const gate = GATE[doc] || GATE.intent;
    // the front matter's own keys, as the file spells them
    const fm = `status: ${esc(from || 'draft')} → <span class="docs-fm-new">${esc(to || '')}</span> · approver: ${t('docs.your_git_name')} · date: ${today}`; // i18n-ignore
    const next = gate.next();
    return `
      <section class="docs-signoff" data-testid="doc-signoff" aria-labelledby="docs-signoff-heading">
        <div class="docs-signoff-head">
          <h3 id="docs-signoff-heading">${spec ? t('docs.sign_off_required', { file }) : t('docs.acceptance_required', { file })}</h3>
          <span class="spacer"></span>
          ${score !== undefined ? `<span class="docs-pill done" data-testid="doc-signoff-review">${open === 1 ? t('docs.review_pill_one', { score: esc(score), count: open }) : t('docs.review_pill', { score: esc(score), count: open })}</span>` : ''}
          <span class="docs-pill${pending ? ' editing' : ' done'}" data-testid="doc-signoff-unreviewed">${pending === 1 ? t('docs.unreviewed_changes_one', { count: pending }) : t('docs.unreviewed_changes', { count: pending })}</span>
        </div>
        ${message ? `<p class="muted small docs-gate-message" title="${esc(message)}">${esc(message)}</p>` : ''}
        <div class="docs-signoff-fm">
          <b class="small">${spec ? t('docs.front_matter_after_sign_off') : t('docs.front_matter_after_acceptance')}</b>
          <code class="docs-signoff-fm-line" data-testid="doc-signoff-frontmatter">${fm}</code>
        </div>
        <div class="docs-signoff-next">${next.map(([title, help]) => `
          <div class="docs-next-card" data-testid="doc-signoff-next"><b>${title}</b><p class="muted small">${help}</p></div>`).join('')}</div>
        <div class="row docs-signoff-actions">
          <button type="button" class="btn" data-testid="doc-gate-accept" data-docs-gate="accept"${wait}>${esc(accept || gate.accept())}</button>
          <button type="button" class="btn ghost" data-testid="doc-gate-revise" data-docs-gate="revise"${wait}>${t('docs.back_to_editing')}</button>
          <button type="button" class="btn ghost" data-testid="doc-gate-cancel" data-docs-stop${wait}>${t('docs.stop')}</button>
          <span class="spacer"></span>
          <span class="muted small mono">${t('docs.versions_count', { count: versions })}</span>
        </div>
      </section>`; // i18n-ignore
  }

  // #263 the label of an accepted document's primary action: the next stage (docs.js's primaryAction)
  const NEXT_STAGE = {
    intent: () => t('docs.write_the_spec'),
    plan: () => t('docs.create_the_issues'),
    spec: () => t('docs.write_the_plan'),
  };
  // #263 the one primary action ({ action, label, gate, disabled, why }, null: none), #325 the next step bar's
  // only filled button (docs-next-step): a gate answer carries data-docs-gate (Send to review at a run's edit
  // gate, the accept at its approval gate), every one data-docs-primary="<action>"; a disabled one says why in
  // its title (and in the bar's status line, nextStepBar)
  // #327 `secondary` ({ gate, label, disabled, why }): a ghost button before it (Send to review beside "Record N
  // decisions" at the edit gate)
  function secondaryButton(s) {
    if (!s) return '';
    return `<button type="button" class="btn ghost docs-secondary" data-testid="docs-send-to-review" data-docs-gate="${esc(s.gate)}"${s.disabled ? off(s.why || '') : ''}>${esc(s.label)}</button>`; // i18n-ignore
  }
  function primaryButton(primary) {
    if (!primary) return '';
    const gate = primary.gate ? ` data-docs-gate="${esc(primary.gate)}"` : '';
    const state = primary.disabled ? off(primary.why || '') : '';
    return `${secondaryButton(primary.secondary)}<button type="button" id="docs-next-step" class="btn primary docs-primary" data-testid="docs-next-step" data-docs-primary="${esc(primary.action)}"${gate}${state}>${esc(primary.label)}</button>`; // i18n-ignore
  }

  // #325 the bottom bar: the status line on the left (why the next step is off, or `note`), the next step on
  // the right, always in the same place
  // #326 `remaining`: the writer's changes still to review, said before the next step (nothing when none)
  const remainingText = (n) => t(n === 1 ? 'docs.changes_remaining_one' : 'docs.changes_remaining', { count: n });
  // #329 `secondaries`: the gate's secondary answers (gateAnswers: details, Back to editing, Stop) in the same bar,
  // before the one filled next step (frame C5a)
  function nextStepBar(primary, note = '', remaining = 0, secondaries = '') {
    const status = primary?.disabled ? primary.why || '' : note;
    const left = remaining > 0 ? remainingText(remaining) : '';
    return `
      <div id="docs-next-step-bar" class="docs-next-step-bar" data-testid="docs-next-step-bar">
        <p id="docs-next-step-status" class="muted small docs-next-step-status" data-testid="docs-next-step-status" role="status" title="${esc(status)}">${esc(status)}</p>
        ${left ? `<span id="docs-changes-remaining" class="badge warn docs-changes-remaining" data-testid="docs-changes-remaining">${esc(left)}</span>` : ''}
        ${secondaries}
        ${primaryButton(primary)}
      </div>`; // i18n-ignore
  }

  // the editor's toolbar (mock-2): the view tabs, the language, the Markdown source toggle and Versions (#325:
  // the primary action left it for the next step bar); PT off without a translation says why, visibly too
  function toolbar({ tab: current, lang: language, translation, source }) {
    const tab = (id, label) => `<button type="button" role="tab" class="${current === id ? 'active' : ''}" aria-selected="${current === id}" data-docs-tab="${id}">${label}</button>`;
    const lang = (id, label, why) => `<button type="button" class="${language === id ? 'active' : ''}" aria-pressed="${language === id}" data-testid="doc-lang-${id}" data-docs-lang="${id}"${why ? off(why) : ''}>${label}</button>`;
    const noPt = translation ? '' : t('docs.pt_unavailable');
    return `
      <div class="docs-toolbar" data-testid="doc-toolbar">
        <div class="seg sm" role="tablist" aria-label="${t('docs.view')}">${tab('edit', t('docs.edit'))}${tab('diff', t('docs.diff'))}${tab('preview', t('docs.preview'))}</div>
        <div class="seg sm" role="group" aria-label="${t('docs.language')}">${lang('en', 'EN', '')}${lang('pt', 'PT', noPt)}</div>
        ${noPt ? `<span class="muted small docs-toolbar-why" data-testid="doc-lang-why">${esc(noPt)}</span>` : ''}
        <div class="docs-toolbar-end">
          <button type="button" class="btn sm ghost${source ? ' active' : ''}" data-testid="doc-source" data-docs-toc="source" aria-pressed="${!!source}">${t('docs.markdown_source')}</button>
          <button type="button" class="btn sm ghost" data-testid="doc-versions" data-docs-tab="diff" title="${t('docs.versions_help')}">${t('docs.versions')}</button>
        </div>
      </div>`; // i18n-ignore
  }

  // #325 the review state of a section in words (DocsSections.states' values)
  const SECTION_STATE = {
    changes: () => t('docs.section_state_changes'),
    decisions: () => t('docs.section_state_decisions'),
    reviewed: () => t('docs.section_state_reviewed'),
    'to-read': () => t('docs.section_state_to_read'),
  };
  const sectionTitle = (s) => s.title || t('docs.section_intro');

  // #325 the section list ({ sections: DocsSections.split's, states: DocsSections.states', current: the chosen
  // index }): one button per section with its title and its state in words; a state that cannot be told is left out
  // #326 pending: { [id]: n } the changes a section still has to review, a badge (nothing at 0)
  // #329 notes: { [id]: n } the review's open notes pinned to a section (DocsReview.counts), a neutral badge (nothing at 0)
  const notesText = (n) => t(n === 1 ? 'docs.notes_open_one' : 'docs.notes_open', { count: n });
  function sectionList({ sections, states, current, pending = {}, notes = {} }) {
    const item = (s, i) => {
      const st = states[s.id] || null;
      const n = Number(pending[s.id] || 0);
      const k = Number(notes[s.id] || 0);
      return `<li><button type="button" class="docs-section-item" data-testid="docs-section-item" data-docs-section="${esc(s.id)}"${st ? ` data-state="${st}"` : ''}${i === current ? ' aria-current="true"' : ''} title="${esc(sectionTitle(s))}">
        <span class="docs-section-name">${esc(sectionTitle(s))}</span>${st ? ` <span class="docs-section-state">${SECTION_STATE[st]()}</span>` : ''}${n > 0 ? ` <span class="badge warn docs-section-pending" data-testid="docs-section-pending" title="${esc(remainingText(n))}">${n}</span>` : ''}${k > 0 ? ` <span class="badge docs-section-notes" data-testid="docs-section-notes" title="${esc(notesText(k))}" aria-label="${esc(notesText(k))}">${k}</span>` : ''}</button></li>`;
    };
    return `<ol class="docs-section-items">${sections.map(item).join('')}</ol>`; // i18n-ignore
  }

  // #325 the previous / next section links under the section ({ prev, next }: sections or null, absent at an edge)
  function sectionNav({ prev, next }) {
    const link = (s, testid, label, arrow) => (s
      ? `<button type="button" class="btn sm ghost docs-section-link" data-testid="${testid}" data-docs-section="${esc(s.id)}" aria-label="${esc(`${label}: ${sectionTitle(s)}`)}">${arrow === '←' ? `← ${esc(sectionTitle(s))}` : `${esc(sectionTitle(s))} →`}</button>`
      : '<span></span>');
    return `${link(prev, 'docs-section-prev', t('docs.previous_section'), '←')}${link(next, 'docs-section-next', t('docs.next_section'), '→')}`; // i18n-ignore
  }

  // #325 the editor's frame: the section list (with the changes by request and the review) on the left, the section
  // pane (toolbar, #326 the change to review, #327 the open decisions' cards, reader iframe, Diff page, mocks,
  // previous / next) on the right, the writer's drawer (closed) and
  // the foot with the drawer's button and the next step bar (#docs-gate); docs.js fills each box
  const editorHtml = () => `
    <div id="docs-editor-area" class="hidden">
      <div id="docs-editor" class="docs-editor" data-testid="doc-editor" data-stage="intent">
        <div id="docs-editor-head" class="docs-editor-head"></div>
        <p id="docs-editor-error" class="error small"></p>
        <div id="docs-verdict" class="docs-verdict-box hidden"></div>
        <div id="docs-editor-body" class="docs-editor-body">
          <nav id="docs-section-list" class="docs-section-list" data-testid="docs-section-list" aria-label="${t('docs.sections')}">
            <div id="docs-section-items"></div>
            <section id="docs-changes" class="docs-changes" data-testid="doc-changes"></section>
            <section id="docs-notes" class="docs-notes hidden"></section>
          </nav>
          <section id="docs-section-pane" class="docs-section-pane" data-testid="docs-section-pane" aria-label="${t('docs.the_document')}">
            <div id="docs-toolbar-box" class="docs-toolbar-box"></div>
            <div id="docs-change-box" class="docs-change-box"></div>
            <div id="docs-decision-box" class="docs-decision-box"></div>
            <iframe id="docs-reader" class="docs-reader" sandbox="allow-same-origin" title="${t('docs.the_document')}"></iframe>
            <section id="docs-diff" class="docs-diff" data-testid="doc-diff" aria-label="${t('docs.diff')}"></section>
            <section id="docs-mocks" class="docs-mocks hidden" data-testid="doc-mocks" aria-label="${t('docs.mocks')}"></section>
            <div id="docs-section-nav" class="docs-section-nav"></div>
          </section>
        </div>
        <section id="docs-writer-drawer" class="docs-writer-drawer" data-testid="docs-writer-drawer" aria-label="${t('docs.writer')}" hidden>
          <div class="docs-writer" data-testid="doc-writer-panel">
            <div class="docs-section-head"><h3>${t('docs.writer')}</h3></div>
            <div id="docs-chat" class="docs-chat"></div>
          </div>
        </section>
        <div class="docs-editor-foot">
          <button type="button" id="docs-writer-toggle" class="btn sm ghost docs-writer-toggle" data-testid="docs-writer-toggle" data-docs-writer-toggle aria-controls="docs-writer-drawer" aria-expanded="false">${t('docs.writer_open')}</button>
          <div id="docs-gate" class="docs-gate" role="group" aria-label="${t('docs.next_step')}"></div>
        </div>
      </div>
    </div>`;

  // the list's button that opens each document (#633: plan.md, written from the signed-off spec)
  const OPEN_LABEL = { intent: 'docs.open_intent', spec: 'docs.open_spec', plan: 'docs.open_plan' };
  const openLabel = (doc) => t(OPEN_LABEL[doc] || OPEN_LABEL.intent);

  window.DocsPanels = {
    GATE,
    NEXT_STAGE,
    editorHtml,
    gateAnswers,
    nextStepBar,
    openLabel,
    review,
    sectionList,
    sectionNav,
    signoff,
    toolbar,
  };
})();
