/* global api */
// Documents screen (#647, Plan & Design › Documents, craftorio-docs intents/2026-10-31-write-doc/spec.md R1, R8-R13): the work
// items of the header's project, read from its repository's docs/work/ (the docs: channels,
// packages/engine/fronts/plan/channels/docs.js), each with its stage and its documents' status (and the
// write-doc runs in progress, reopened with their gate). New item starts the write-doc workflow
// (workflows/write-doc.yaml), whose worktree the service writes: the skeleton, the writer's draft,
// each request (the docs: channels take the runId); an accepted intent offers Write the spec. The editor draws the document
// in a sandboxed iframe without scripts (each block tagged with its source lines, data-src); a
// selection on the page becomes the chip above the writer's chat (AgentChat, agent-chat.js, pasted
// images too), and each request is a writer turn of the run's human_edit gate (run:request-edit)
// whose answer the service swaps into the source and its translation, one commit per request
// (docs:apply-request). The changes by request list those commits with their unreviewed queue (Mark
// reviewed, Undo this change); Send to review ends the edit; the approval gate's Accept intent / Sign
// off spec changes the front matter and commits (docs:accept) before it answers the gate. A signed-off
// spec offers Create epic and phase issues (its list row too: the Backlog's Product Owner proposes them
// with their mockup coverage, #670) and Start the Build (the Roadmap): nothing is filed or started
// before that click. A Discovery card's Write a document (#649) and a Backlog issue's Enrich (#648) start their writer here too (writeDocForCard).
// #182 a new item (New item, writeDocForCard) is docs/work/<today>-<name>/ (DocModel.datedItem); docs-sort orders the list.
// #671 the screens follow the spec's mockups (craftorio-docs intents/2026-10-31-write-doc/images/): the list rows show their
// SDLC stage chain (#319: one centred column, the New item composer on top, docs-new-item.js (DocsNewItem), and the
// items as cards with their five-stage track, state badge, actions (docs-card-actions.js) and filters, DocModel.itemState); the
// editor has the item's six SDLC steps, the contents with each requirement, the toolbar (Edit / Diff /
// Preview, EN / PT, Versions, Send to review) and the writer panel (Apply now or Queue, Attach image)
// (living-doc, mock-2); each change by request is a versioned card whose detail holds Undo this change
// and Mark reviewed (mock-3); the review shows its score, its rubric checks and the anchored notes with
// Apply / Edit / Dismiss (mock-4); the approval gate is the sign-off panel (mock-5). Several writers is
// write-doc's Arena mode (#648); a reference screen (captures, phase 3) is shown disabled. The toolbar, the review and the sign-off markup live in docs-panels.js (DocsPanels); the Diff tab's page of a
// change (its touched sections, docs:read-at) in docs-diff.js (DocsDiff); the sections with their
// anchors and the reader's page in docs-page.js (DocsPage); the SDLC steps and the list's rows in
// docs-list.js (DocsList); #263 the toolbar's one primary action by the document's state in docs-primary.js (DocsPrimary); #308 a missing documents repository (docs:location) and its Add in docs-add-repo.js (DocsAddRepo).
// #650 (spec R16) the list has two tabs: Items and Intents (docs:intents, every docs/work/<item>/intent.md
// with its status and its link back to the maintain.md that opened it). The Maintain step reads the item's maintain.md (the incidents the Monitor and the Night watch
// record, the post-mortems) and never starts a writer; the document's mocks run in an opaque-origin
// iframe (DocsPage.mockFrame: sandbox allow-scripts, a CSP without network).
// #325 (model C, "review by sections") the editor fits the window: the document's `##` sections with their review
// state on the left (docs-sections.js, DocsSections; drawn with the writer's drawer by docs-section-view.js; the changes to review read from the unreviewed changes'
// touched sections), the chosen section on the right with its previous / next links, the person's one next step in
// the bottom bar (DocsPanels.nextStepBar, a status line saying why it is off) and the writer's chat in a drawer,
// closed until its button or a selected passage (the English or, #321, the pt-BR text) opens it; #322 every
// disabled control has a title saying what it waits for. #326 the writer's changes reviewed one at a time in the section pane (docs-changes.js, DocsChanges).
// #327 the open decisions as option cards in the section pane, every answer recorded in one writer pass (docs-decisions.js, DocsDecisions).
// #331 a plan's sign-off previews its issues, epic and roadmap stage, then shows them created (docs-signoff.js, DocsSignoff).
// #329 the review's score as a verdict coloured by quality above the document, its open notes listed apart and pinned to
// their sections (counted in the section list, "General" for an old review's), Apply / Edit / Discard each and "Apply N
// notes" as the bar's next step while any is open (docs-review.js, DocsReview); an intent's or a spec's approval gate
// has no sign-off panel over the document any more (DocsPanels.gateAnswers).
// Registers itself with registerView (view-registry.js); uses app.js globals ($, esc, state, api,
// errMsg, openModal, closeModal, showToast, showView, confirmDialog), markdownHtml (artifact-render.js),
// DocModel (packages/shared/doc-model.js), CurrentProject and AgentChat.
(() => {
  const FILE = 'write-doc.yaml';
  const slugOf = (title) => window.DocModel.itemName(title); // read when called: the module may load later
  const { SDLC, acceptedStatus, docFile, fileName, itemFolder, signedOff, statusBadge, statusLabel, stepOfDoc } = window.DocsList;

  // open: the document in the editor { item, doc, data (docs:read), runId, base (the commit the
  // run started from, docs:changes'), gate (the run's waiting approval.requested), changes,
  // unreviewed, notes and checks (the reviewer's), messages, selection, requesting (a request in
  // flight), tab (edit | diff | preview), lang (en | pt), source (the markdown shown), mode (now |
  // queue), queue (the queued requests), pendingNotes (applied at the next edit gate), changeOpen,
  // #325 section (the chosen section's index), reviewed (the section ids marked reviewed: none is kept yet), #327 answers, decisionFocus, pendingDecisions (docs-decisions.js) }
  // #650 view: the list's tab (items | intents), intents: docs:intents' rows; #182 sort: the Items' order (oldest | date)
  // #319 filter: the cards' filter group (all | you | running | done | stopped)
  const docs = { projectId: null, items: [], intents: [], view: 'items', sort: 'oldest', filter: 'all', seq: 0, open: null, chat: null, busy: false, early: [] };

  const projectFolder = () => (state.projects || []).find((p) => p.id === docs.projectId)?.folder || null;
  const listError = (msg) => { $('#docs-list-error').textContent = msg || ''; };
  const editorError = (msg) => { const p = $('#docs-editor-error'); if (p) p.textContent = msg || ''; };

  // #671 the header's project, also before the app's start has listed the projects
  const currentProjectId = async () => (await (window.CurrentProject?.resolve?.() ?? window.CurrentProject?.get?.())) || null;

  // ---- the list ---------------------------------------------------------------------------------
  async function refresh() {
    const seq = ++docs.seq;
    docs.projectId = await currentProjectId();
    let [items, intents, location, error] = [[], [], null, '']; // #308 location: docs:location's answer
    if (docs.projectId) {
      try {
        [items, intents, location] = await Promise.all([api.listDocItems(docs.projectId), api.listDocIntents?.(docs.projectId) ?? [], api.docsLocation?.(docs.projectId) ?? null]);
      } catch (e) { error = errMsg(e); }
    }
    if (seq !== docs.seq) return; // a newer refresh answers
    docs.location = location || null;
    docs.items = items || [];
    docs.intents = Array.isArray(intents) ? intents : [];
    listError(error);
    renderList();
    const box = $('#docs-intents');
    if (box) box.innerHTML = DocsList.intentsHtml(docs.intents, docs.projectId);
    DocsList.applyView(docs.view);
  }

  // #650 an intent opens in the editor, with its write-doc run if any (#263 a draft starts no writer)
  async function openIntent(item) {
    if (docs.busy) return;
    const row = docs.intents.find((i) => i.item === item);
    const it = docs.items.find((i) => i.item === item);
    const runId = DocsList.runOf(it, 'intent');
    docs.busy = true;
    try {
      await openDoc(item, 'intent', runId);
      const o = docs.open;
      if (!o || o.item !== item) return;
      o.title = row?.title || it?.title || window.DocModel.itemLabel(item);
    } catch (e) {
      editorError(errMsg(e));
    } finally { docs.busy = false; }
  }

  // #670: the Product Owner proposes the epic and one issue per phase of a signed-off spec, each
  // screen task with its mockup, and checks that every mockup in scope has an issue (the Backlog's drawer)
  async function proposeIssues(item) {
    // the drawer plans for the Backlog's project: this item's, before the Backlog has loaded it
    window.BacklogActions?.focusProject?.(docs.projectId);
    showView('backlog');
    await window.BacklogPO?.ask(`Create the epic and one issue per phase from the signed-off spec ${itemFolder(docs.items.find((i) => i.item === item), item, docs.open?.item === item ? docs.open.data?.source?.file : null)}spec.md: every screen task names and embeds its mockup.`);
  }

  function renderList() {
    const project = (state.projects || []).find((p) => p.id === docs.projectId) || null; // #12 the issue links' page
    // #308 a missing documents repository: its notice and no New item, never docs/work/
    const notice = DocsAddRepo.notice(docs.projectId, docs.location, project?.name);
    // #319 the filters with their counts and the track's legend, above the cards (none with the notice)
    $('#docs-lead').textContent = t('docs.lead', { folder: docs.location?.folder || 'docs/work' }); // #259/#302 where they live
    const tools = $('#docs-list-tools');
    if (tools) tools.innerHTML = notice || !docs.projectId || !docs.items.length ? '' : DocsList.filtersHtml(window.DocModel.filterCounts(docs.items), docs.filter) + DocsList.legendHtml();
    $('#docs-list').innerHTML = notice || DocsList.itemsHtml(docs.items, docs.projectId, project, docs.sort, { filter: docs.filter, pinned: window.DocsNewItem?.pinned?.() });
  }

  function onListClick(e) {
    if (DocsAddRepo.click(e, refresh)) return undefined;
    // #319 a card's action: docs-card-actions.js (DocsCardActions)
    const action = e.target.closest('[data-action]');
    if (action && !action.disabled) return DocsCardActions.run(action.dataset.action, docs.items.find((i) => i.item === action.dataset.item), { startDoc, proposeIssues, openDoc });
    const open = e.target.closest('[data-docs-open]');
    if (open) return openDoc(open.dataset.item, open.dataset.docsOpen, open.dataset.run || null);
    return undefined;
  }

  // #319 a filter (on #docs-list-area: the filters are drawn above the list) shows that group only
  function onFilterClick(e) {
    const f = e.target.closest?.('[data-docs-filter]')?.dataset?.docsFilter || e.target?.dataset?.docsFilter;
    if (!f) return;
    docs.filter = ['you', 'running', 'done', 'stopped'].includes(f) ? f : 'all';
    renderList();
  }

  // A new document: its write-doc run creates the skeleton in the run's worktree, drafts and edits it; `writers`: Arena mode (#648)
  async function startDoc(item, doc, title, writers = null) {
    if (docs.busy) return;
    docs.busy = true;
    listError('');
    try {
      // creating: its run writes the skeleton, the first read has nothing yet
      await openDoc(item, doc, null, { creating: true });
      Object.assign(docs.open, { title: title || item, writers });
      await startWriter();
      refresh();
    } catch (e) {
      listError(errMsg(e));
    } finally { docs.busy = false; }
  }

  // The write-doc run of a document → its startRun answer { runId }; folder: the project's (none: left out)
  async function runWriter(projectId, folder, { item, doc, title, writers, prompt, issue }) {
    const inputs = { ...(folder ? { project_path: folder } : {}), item, document: doc, title: title || item, ...(writers ? { writers } : {}), ...(prompt ? { prompt } : {}) };
    // the run starts from and merges into the project's default branch (main, master, develop…)
    const hints = await api.projectInputHints?.(projectId).catch(() => null);
    if (hints?.defaultBranch) inputs.base_branch = hints.defaultBranch; // an issue's run records it (run.issues)
    // #805 baseChoice: this screen does not ask about a local base behind origin: a toast and the run's log say it
    const payload = { file: FILE, inputs, mock: !!state.simulationOnly, projectId, baseChoice: 'continue', ...(issue ? { issues: [issue] } : {}) };
    const out = await api.startRun(payload); // an ended run of the issue kept commits (#112, #170): from scratch or nothing (null)
    const run = !out?.kept ? out : (await keptWorkDialog(out.kept) === 'scratch' ? await api.startRun({ ...payload, confirmed: true }) : null);
    if (run?.baseCheck) baseStartedToast(run.baseCheck);
    return run;
  }

  async function startWriter() {
    const o = docs.open;
    const folder = projectFolder();
    if (!o || !folder) { editorError(t('docs.the_project_has_no_folder')); return; }
    o.starting = true;
    docs.early = [];
    renderGate();
    try {
      const out = await runWriter(docs.projectId, folder, o);
      if (docs.open !== o || !out) return; // no out: the owner kept the ended run's work
      o.runId = out.runId;
      const early = docs.early.splice(0).filter((ev) => ev.run_id === o.runId); // first events may come before startRun answers
      for (const ev of early) await onRunEvent(ev);
    } catch (e) {
      editorError(errMsg(e));
    } finally { o.starting = false; o.creating = false; }
    renderGate();
  }

  // ---- the editor ---------------------------------------------------------------------------------
  // runId: the write-doc run in progress on this document (the list's), its waiting gate found again
  async function openDoc(item, doc, runId, { creating = false, projectId = null } = {}) {
    docs.projectId = projectId || (await currentProjectId()) || docs.projectId;
    // opened before the list was read (DocsActions); the writer panel drawn in the saved language
    if (!docs.items.length && docs.projectId) docs.items = (await api.listDocItems(docs.projectId).catch(() => [])) || [];
    if (!docs.chat) mountChat();
    docs.open = {
      item, doc, data: null, runId: runId || null, creating, base: null, gate: null, changes: [], unreviewed: [], notes: [], checks: [], messages: [], selection: null, problems: [],
      tab: 'edit', lang: 'en', source: false, mode: 'now', queue: [], pendingNotes: [], changeOpen: null,
      section: 0, reviewed: [], answers: {}, decisionFocus: null, pendingDecisions: null,
    };
    $('#docs-list-area').classList.add('hidden');
    $('#docs-editor-area').classList.remove('hidden');
    setDrawer(false);
    $('#docs-editor').dataset.stage = doc;
    editorError('');
    docs.chat?.setMessages([]);
    if (runId) await restoreGate(docs.open);
    await reload();
  }

  async function restoreGate(o) {
    try {
      const run = (await api.listActiveRuns?.() || []).find((r) => r.runId === o.runId);
      if (docs.open !== o) return;
      if (!run) { DocsPrimary.forgetRun(o, docs.items); await refresh(); return; }
      const g = (run.gates || [])[0];
      if (g) o.gate = g.edit || g.step_id !== 'edit' ? g : { ...g, edit: { agent: 'writer' } };
    } catch (e) { editorError(errMsg(e)); }
  }

  function closeDoc() {
    docs.open = null;
    $('#docs-editor-area').classList.add('hidden');
    $('#docs-list-area').classList.remove('hidden');
    refresh();
  }

  // The document, its translation and its changes read again (after a draft, a request, an undo).
  async function reload() {
    const o = docs.open;
    if (!o) return;
    try {
      const [data, ch] = await Promise.all([
        api.readDoc(docs.projectId, o.item, o.doc, o.runId).catch((e) => {
          // a new item's run has not written its skeleton yet: the writer is working
          if (o.runId || o.starting || o.creating) return null;
          throw e;
        }),
        api.listDocChanges(docs.projectId, o.item, o.doc, o.base, o.runId),
      ]);
      if (docs.open !== o) return;
      editorError('');
      o.data = data;
      o.changes = ch.changes || [];
      o.unreviewed = ch.unreviewed || [];
      o.base = o.base || ch.base || null;
      if (!o.data?.translation && o.lang === 'pt') o.lang = 'en';
    } catch (e) { editorError(errMsg(e)); }
    renderEditor();
  }

  // the changes still in the document, oldest first; the draft is v1, each request the next version
  const liveChanges = (o) => o.changes.filter((c) => !c.undone);
  const versionOf = (o) => liveChanges(o).length + 1;
  const stepName = (doc) => SDLC[stepOfDoc(doc)]?.name() || '';

  function renderEditor() {
    const o = docs.open;
    if (!o) return;
    renderHead();
    renderSections();
    renderToolbar();
    renderReader();
    review.render(); decisions.render();
    renderChip();
    renderQueue();
    renderChanges();
    renderNotes();
    renderGate();
  }

  // #671 the title bar (mock-2) and the item's SDLC steps (living-doc.jpg)
  function renderHead() {
    const o = docs.open;
    const status = o.data?.status || 'draft';
    const it = docs.items.find((i) => i.item === o.item);
    const title = it?.title || o.title || window.DocModel.itemLabel(o.item);
    const current = stepOfDoc(o.doc);
    const has = (doc) => doc && (doc === 'maintain' ? !!it?.maintain : (it?.docs || []).some((d) => d.doc === doc));
    const steps = SDLC.map((s, i) => {
      const cur = i === current;
      const name = `<span class="docs-step-num">${i + 1}</span><span class="docs-step-text"><b>${s.name()}</b><span class="mono small">${s.file}</span></span>`; // #261 the status sits in the title bar, so no step grows
      const inner = !cur && has(s.doc) ? `<button type="button" class="docs-step-open" data-docs-step-open="${s.doc}">${name}</button>` : name;
      return `<li class="docs-step${cur ? ' current' : ''}${i < current ? ' done' : ''}" data-testid="doc-step"${cur ? ' aria-current="step"' : ''}>${inner}</li>`;
    }).join('<li class="docs-step-arrow" aria-hidden="true">→</li>'); // i18n-ignore
    const version = `${esc(docFile(o.doc))} · v${versionOf(o)}${o.gate?.edit ? ` · ${t('docs.pill_editing')}` : ''}`; // i18n-ignore
    const folder = itemFolder(it, o.item, o.data?.source?.file); // #264 the documents' real folder
    $('#docs-editor-head').innerHTML = `
      <div class="docs-titlebar" data-testid="doc-titlebar">
        <button type="button" class="btn sm ghost docs-back" data-docs-back aria-label="${t('docs.back_to_the_list')}" title="${t('docs.back_to_the_list')}">←</button>
        <span class="docs-titlebar-text" title="${esc(title)}">${t('docs.documents')} · ${esc(title)}</span>
        ${statusBadge(status, 'doc-status', 'docs-head-status')}
        <span class="mono muted small docs-version" data-testid="doc-version" title="${esc(o.data?.source?.file || '')}">${version}</span>
      </div>
      <div class="docs-itemhead">
        <div class="docs-itemhead-name">
          <b title="${esc(title)}">${esc(title)}</b>
          <span class="mono muted small" data-testid="doc-folder" title="${esc(folder)}">${esc(folder)}</span>
        </div>
        <ol class="docs-stepper" data-testid="doc-stepper">${steps}</ol>
      </div>`; // i18n-ignore
  }

  // the markdown shown in the reader and the contents: the source or, in PT, its translation
  const shownMarkdown = (o) => (o.lang === 'pt' && o.data?.translation ? o.data.translation.markdown : o.data?.source?.markdown) || '';
  // the sections of the document with their anchors (docs-page.js)
  const outline = (md, doc) => DocsPage.outline(md, doc);

  // a review note's anchor ("costs", "#spec-r2") matches a section's id, key or slug
  const noteKey = (anchor) => String(anchor || '').replace(/^#/, '');
  const matchesNote = (sec, doc, anchor) => {
    const a = noteKey(anchor);
    return a === sec.id || a === sec.key || a === sec.slug || `${doc}-${a}` === sec.id;
  };

  // ---- #325 the sections and the writer's drawer (docs-section-view.js) ----------------------------
  const { changeRanges, chooseSection, drawerOpen, loadDiff, renderSections, sectionAt, sectionsOf, setDrawer } = DocsSectionView.create({
    docs, shownMarkdown, liveChanges, kicker: (o) => `${stepName(o.doc)} · ${docFile(o.doc)}`, renderDiff, renderReader, renderToolbar, // i18n-ignore
    pendingBySection: (o) => review.pendingBySection(o), notesBySection, renderReview: () => { review.render(); decisions.render(); renderGate(); } });
  const review = DocsChanges.create({ docs, liveChanges, shownMarkdown, sectionAt, renderChip, setDrawer }); // #326 one change at a time
  const decisions = DocsDecisions.create({ docs, sectionsOf, sectionAt, renderGate, reload: () => reload(), startWriter: () => startWriter(), editorError: (m) => editorError(m) }); // #327
  const signoff = DocsSignoff.create({ docs, render: () => renderGate(), error: (m) => editorError(m), showView: (v) => showView(v), refresh: () => refresh() }); // #331 a plan's issues

  // #671 the toolbar of mock-2: the view tabs, the language, the Markdown source and Versions
  function renderToolbar() {
    const o = docs.open;
    const box = $('#docs-toolbar-box');
    if (!o || !box) return;
    box.innerHTML = window.DocsPanels.toolbar({ tab: o.tab, lang: o.lang, translation: !!o.data?.translation, source: o.source });
    $('#docs-editor-body')?.classList.toggle('docs-mode-diff', o.tab === 'diff');
  }

  // the reader's page (docs-page.js), in a sandboxed iframe without scripts: #325 the chosen section only (the
  // whole file in Markdown source), the blocks changes still to review touched marked
  function renderReader() {
    const frame = $('#docs-reader');
    const o = docs.open;
    if (!frame || !o) return;
    const list = sectionsOf(o);
    const sec = list[sectionAt(o, list)] || null;
    const changed = changeRanges(o) || [];
    o.drawnChanges = JSON.stringify(changed);
    frame.srcdoc = DocsPage.html(shownMarkdown(o), { doc: o.doc, kicker: `${stepName(o.doc)} · ${docFile(o.doc)} · v${versionOf(o)}`, preview: o.tab === 'preview', source: o.source, range: sec, changed }); // i18n-ignore
    renderMocks();
  }

  // #650 the document's ```html mock blocks, each running in its own opaque-origin frame (DocsPage.mockFrame);
  // #325 the chosen section's
  function renderMocks() {
    const box = $('#docs-mocks');
    const o = docs.open;
    if (!box || !o) return;
    const secs = sectionsOf(o);
    const list = o.source ? [] : DocsPage.mocks(secs[sectionAt(o, secs)]?.text ?? shownMarkdown(o));
    box.classList.toggle('hidden', !list.length);
    DocsPage.mountMocks(box, list.length
      ? `<div class="docs-section-head"><h3>${t('docs.mocks')}</h3><span class="muted small">${t('docs.mocks_help')}</span></div>${list.map((m) => DocsPage.mockFrame(m.html, { title: t('docs.mock_title', { title: m.title }) })).join('')}`
      : '');
  }

  // A selection on the page: the block it starts in (its data-src) and its text, for the chip. The Edit
  // tab's text maps back to the lines a request replaces: the English source's, or (#321) the pt-BR
  // text's, which DocModel.selectionPayload maps to the source's lines. #325 it opens the writer's drawer.
  function onReaderSelect() {
    const o = docs.open;
    const doc = $('#docs-reader')?.contentDocument;
    const sel = doc?.getSelection?.();
    if (!o?.data || !sel || sel.isCollapsed || o.tab !== 'edit' || o.source) return;
    const node = sel.getRangeAt(0).startContainer;
    const block = (node.nodeType === 1 ? node : node.parentElement)?.closest('[data-src]');
    if (!block) return;
    const file = o.lang === 'pt' && o.data.translation ? o.data.translation.file : o.data.source.file;
    o.selection = { file, src: block.dataset.src, text: sel.toString().trim(), title: sectionTitle(block) };
    renderChip();
    setDrawer(true);
    docs.chat?.refresh?.();
  }

  // the heading above a block (the section the selection is in)
  function sectionTitle(block) {
    for (let el = block; el; el = el.previousElementSibling) if (/^H[1-6]$/.test(el.tagName)) return el.textContent;
    return '';
  }

  // #322 what a disabled Send waits for ('' when it can send): the chat's title on Send, shown under the chip too
  function sendWhy(o) {
    if (!o) return '';
    if (o.requesting || o.answering) return t('docs.primary_wait_request');
    if (o.mode === 'queue' ? !o.data : !o.gate?.edit) return t('docs.the_writer_is_not_waiting');
    return o.selection ? '' : t('docs.select_a_passage_on_the_page');
  }

  function renderChip() {
    const box = $('#docs-chip');
    const s = docs.open?.selection;
    if (!box) return;
    const why = sendWhy(docs.open);
    box.innerHTML = `<span class="muted small docs-chip-label">${t('docs.selected')}</span>${s ? `
      <span class="docs-chip" data-testid="doc-selection-chip" title="${esc(s.text)}">
        <span class="badge">${esc(s.title || t('docs.selection'))}</span>
        <span class="docs-chip-text">${esc(s.text)}</span>
        <button type="button" class="docs-chip-x" data-docs-unselect aria-label="${t('docs.clear_the_selection')}">×</button>
      </span>` : ''}${why || !s ? `<p class="muted small" data-testid="doc-send-why">${esc(why || t('docs.select_a_passage_on_the_page'))}</p>` : ''}`;
  }

  // One request: a writer turn of the edit gate with the selection payload, its answer swapped into
  // both files as one commit. #671: in Queue mode the request waits in the queue instead.
  async function sendRequest(text, attachments) {
    const o = docs.open;
    if (o?.mode === 'queue') {
      if (!o.selection) return { ok: false, error: t('docs.select_a_passage_first') };
      o.queue = [...o.queue, { text, selection: o.selection, attachments: attachments || [] }];
      o.selection = null;
      renderChip();
      renderQueue();
      return { messages: o.messages };
    }
    if (!o?.gate?.edit || !o.runId) return { ok: false, error: t('docs.the_writer_is_not_waiting') };
    if (!o.selection) return { ok: false, error: t('docs.select_a_passage_first') };
    const payload = window.DocModel.selectionPayload({ selection: o.selection, source: o.data.source, translation: o.data.translation });
    const prompt = [
      `Request: ${text}`,
      `Selection (${payload.anchor}, lines ${payload.lines.start}-${payload.lines.end} of ${payload.file}):`,
      JSON.stringify(payload),
      'Answer source_text with the lines that replace these lines, translation_text with the same lines in Português (Brasil), reply with one sentence.',
    ].join('\n');
    o.messages = [...o.messages, { role: 'user', text, ts: new Date().toISOString() }];
    // the gate waits for this request's commit: Send to review and the approval are off until then
    o.requesting = true;
    renderGate();
    try {
      const images = await savedImages(attachments);
      const turn = await api.requestEdit(o.runId, o.gate.approval_id, prompt, images.length ? images : undefined);
      const out = turn?.output || {};
      if (typeof out.source_text !== 'string') throw new Error(t('docs.the_writer_gave_no_text'));
      const tr = o.data.translation ? window.DocModel.alignedLines(o.data.source.markdown, o.data.translation.markdown, payload.lines) : null;
      const done = await api.applyDocRequest(docs.projectId, o.item, o.doc, `req-${Date.now()}`, text, { lines: payload.lines, text: out.source_text },
        tr && typeof out.translation_text === 'string' ? { lines: tr, text: out.translation_text } : null, o.runId);
      if (docs.open !== o) return { messages: o.messages };
      o.problems = done.problems || [];
      o.selection = null;
      o.changeOpen = null;
      o.messages = [...o.messages, { role: 'agent', text: out.reply || turn.text || '', ts: new Date().toISOString() }];
      o.requesting = false;
      await reload();
      return { messages: o.messages };
    } catch (e) {
      o.messages = o.messages.slice(0, -1);
      return { ok: false, error: errMsg(e) };
    } finally {
      if (o.requesting) { o.requesting = false; renderGate(); }
    }
  }

  // The chat's pasted images ({ name, dataUrl }) saved as files (clipboard:saveImage, as PasteImage
  // does), the { path, name } run:request-edit reads
  async function savedImages(attachments) {
    const out = [];
    for (const a of attachments || []) {
      if (a?.path) { out.push({ path: a.path, name: a.name }); continue; }
      const url = String(a?.dataUrl || '');
      if (!url.includes(',')) continue;
      const saved = await api.clipboardSaveImage(url.slice(url.indexOf(',') + 1), a.name || 'image.png');
      out.push({ path: saved.path, name: saved.name || a.name });
    }
    return out;
  }

  // ---- #671 the writer panel's queue and controls (mock-2) ---------------------------------------
  function renderQueue() {
    const o = docs.open;
    const box = $('#docs-queue');
    if (!o || !box) return;
    const canApply = !!(o.gate?.edit && o.runId && !o.requesting && !o.answering);
    // #322 off: why, in its title and beside it
    const why = canApply ? '' : t(o.requesting || o.answering ? 'docs.primary_wait_request' : 'docs.queue_wait');
    box.innerHTML = o.queue.length ? `
      <div class="docs-queue-head"><span class="small muted">${t('docs.queued_requests', { count: o.queue.length })}</span>
        ${why ? `<span class="small muted docs-queue-why">${esc(why)}</span>` : ''}
        <button type="button" class="btn sm ghost" data-docs-queue-apply${why ? ` disabled title="${esc(why)}"` : ''}>${t('docs.apply_queued')}</button></div>
      <ul class="docs-queue-list">${o.queue.map((q, i) => `
        <li><span class="docs-queue-text" title="${esc(q.text)}">“${esc(q.text)}”</span>
          ${q.error ? `<span class="error small docs-queue-error" title="${esc(q.error)}">${esc(q.error)}</span>` : ''}
          <button type="button" class="docs-chip-x" data-docs-queue-remove="${i}" aria-label="${t('docs.remove_from_queue')}">×</button></li>`).join('')}</ul>` : ''; // i18n-ignore
    syncMode();
  }

  // the Apply now / Queue toggle's state
  function syncMode() {
    const o = docs.open;
    const now = $('#docs-mode-now');
    const queue = $('#docs-mode-queue');
    if (!o || !now || !queue) return;
    now.classList.toggle('active', o.mode === 'now');
    queue.classList.toggle('active', o.mode === 'queue');
    now.setAttribute('aria-pressed', String(o.mode === 'now'));
    queue.setAttribute('aria-pressed', String(o.mode === 'queue'));
  }

  // A request sent without the text box (a queued one, a review note), drawn in the writer's chat;
  // its answer ({ ok: false, error } on a failure) says whether it was applied
  async function sendFromView(text, attachments) {
    const o = docs.open;
    docs.chat?.update?.({ busy: true });
    const res = await sendRequest(text, attachments);
    docs.chat?.update?.({ busy: false, messages: o.messages, error: res?.ok === false ? res.error : '' });
    return res;
  }

  // The queued requests sent one by one, from the end of the document up, so that each request's
  // lines are still where its selection found them; one that fails stays queued with its error
  async function applyQueue() {
    const o = docs.open;
    if (!o?.gate?.edit) return;
    o.mode = 'now';
    // #321 a pt-BR selection's src is the translation's line: order by the source's line (selectionPayload's rule)
    const start = (q) => {
      try {
        return window.DocModel.selectionPayload({ selection: q.selection, source: o.data.source, translation: o.data.translation }).lines.start;
      } catch { return Number(String(q.selection?.src || '0').split('-')[0]); }
    };
    const list = [...o.queue].sort((a, b) => start(b) - start(a));
    for (const q of list) {
      if (docs.open !== o || !o.gate?.edit) break;
      o.selection = q.selection;
      const res = await sendFromView(q.text, q.attachments);
      if (res?.ok === false) q.error = res.error;
      else o.queue = o.queue.filter((x) => x !== q);
    }
    o.selection = null;
    renderChip();
    renderQueue();
  }

  function attachImages(files) {
    for (const file of [...(files || [])]) {
      const r = new FileReader();
      r.onload = () => docs.chat?.addAttachment({ name: file.name || 'image.png', type: file.type, size: file.size, dataUrl: r.result });
      r.readAsDataURL(file);
    }
  }

  // ---- the changes by request (#671: mock-3) -----------------------------------------------------
  // the change whose page is open: the one clicked, else the newest unreviewed one, else the newest
  function openChange(o) {
    const list = liveChanges(o);
    return list.find((c) => c.commit === o.changeOpen) || [...DocsChanges.toReview(list, o.unreviewed)].pop() || list[list.length - 1] || null;
  }

  // #326 the commits still to review (DocsChanges.toReview: a chosen option enters reviewed)
  const toReviewIds = (o) => DocsChanges.toReview(liveChanges(o), o.unreviewed).map((c) => c.commit);

  function renderChanges() {
    const o = docs.open;
    const box = $('#docs-changes');
    if (!o || !box) return;
    box.innerHTML = DocsDiff.cards({ list: liveChanges(o), open: openChange(o), unreviewed: toReviewIds(o), problems: o.problems });
    renderDiff();
  }

  // The Diff tab's page (mock-3): the open change's head and actions, the sections it touched (read
  // at the change and its parent, docs:read-at, once per change: loadDiff) and the footnote
  function renderDiff() {
    const o = docs.open;
    const box = $('#docs-diff');
    if (!o || !box) return;
    const c = openChange(o);
    if (!c) { box.innerHTML = `<p class="muted small">${t('docs.no_change_yet')}</p>`; return; }
    o.diffs = o.diffs || {};
    if (o.tab === 'diff') loadDiff(o, c);
    const v = liveChanges(o).indexOf(c) + 2;
    box.innerHTML = DocsDiff.panel({
      doc: o.doc,
      from: v - 1,
      to: v,
      file: fileName((c.files || []).find((f) => /\.md$/.test(f) && !/\.pt-BR\.md$/.test(f)) || docFile(o.doc)),
      subject: c.subject,
      commit: c.commit,
      canUndo: !!o.runId,
      unreviewed: toReviewIds(o).includes(c.commit),
      diff: o.diffs[c.commit],
    });
  }

  async function undoChange(commit) {
    const o = docs.open;
    const change = o.changes.find((c) => c.commit === commit);
    try {
      await api.undoDocChange(docs.projectId, commit, o.runId);
      o.changeOpen = null;
      o.focusReview = true; // #326 the focus moves to the next change
      await reload();
      showToast(t('docs.change_undone'), change?.subject || '');
    } catch (e) { editorError(errMsg(e)); }
  }

  async function markReviewed(commit) {
    const o = docs.open;
    if (!o?.runId) return;
    try { await api.markDocReviewed(o.runId, commit); o.focusReview = true; await reload(); } catch (e) { editorError(errMsg(e)); }
  }

  // ---- the review (#671: mock-4; #329 the verdict and the notes pinned to the sections, docs-review.js) -------------
  // the open notes (a note applied at the approval gate waits, queued, for the writer: no longer open)
  const openNotes = (o) => (o?.notes || []).filter((n) => !n.queued);
  const sourceSections = (o) => DocsSections.split(o?.data?.source?.markdown || '');
  // #329 { [shown section id]: n } the open notes pinned to each section (grouped on the source, matched by index in PT)
  function notesBySection(o, list) {
    const src = sourceSections(o);
    const counts = DocsReview.counts(DocsReview.group(openNotes(o), src, o.doc));
    const out = {};
    list.forEach((s, k) => { if (counts[src[k]?.id]) out[s.id] = counts[src[k].id]; });
    return out;
  }

  // the verdict (the score coloured by quality, in words) above the document, the open notes grouped by section and the
  // rubric checks in the left column
  function renderNotes() {
    const o = docs.open;
    const box = $('#docs-notes');
    const band = $('#docs-verdict');
    if (!o || !box) return;
    const open = openNotes(o);
    if (band) {
      const verdict = DocsReview.verdictHtml({ score: o.score, open: open.length });
      band.classList.toggle('hidden', !verdict);
      band.innerHTML = verdict;
    }
    const notes = DocsReview.notesHtml({ notes: open, sections: sourceSections(o), doc: o.doc, index: (n) => o.notes.indexOf(n), canApply: !!o.runId, why: t('docs.the_writer_is_not_waiting') });
    const html = `${notes}${DocsPanels.review({ checks: o.checks })}`;
    box.classList.toggle('hidden', !html);
    box.innerHTML = html;
  }

  // the selection a review note points to: the first block of its section, its quote when it is there; #329 a note
  // pinned by a requirement's section (DocsReview), else (General) the document's first section with text
  function noteSelection(n) {
    const o = docs.open;
    const md = o?.data?.source?.markdown;
    const list = outline(md || '', o?.doc);
    const pinned = sourceSections(o).find((s) => s.id === DocsReview.sectionOf(n.anchor, sourceSections(o), o?.doc));
    const sec = list.find((s) => matchesNote(s, o.doc, n.anchor))
      || (pinned && list.find((s) => s.first && s.first.start >= pinned.start && s.first.start <= pinned.end && s.blocks.some((b) => b.heading === null)))
      || list.find((s) => s.blocks.some((b) => b.heading === null));
    if (!sec) return null;
    const b = sec.blocks.find((x) => x.heading === null) || sec.first;
    const text = md.split('\n').slice(b.start - 1, b.end).join('\n');
    return { file: o.data.source.file, src: `${b.start}-${b.end}`, text: n.quote && text.includes(n.quote) ? n.quote : text, title: sec.title || sec.text };
  }

  const noteRequest = (n) => `Apply the review note on #${noteKey(n.anchor)}: ${n.text}`;

  // #329 the bar's "Apply N notes": every open note to the writer (at the approval gate, back to editing first: they
  // are sent once the writer waits again, onRunEvent)
  async function applyNotes() {
    const o = docs.open;
    const list = openNotes(o);
    if (!list.length || !o.runId || !o.gate) return undefined;
    if (o.gate.edit) { for (const n of list) await applyNote(n); return undefined; }
    for (const n of list) { n.queued = true; o.pendingNotes.push(n); }
    notesChanged();
    if (!yesNoGate(o.gate)) await answerGate('revise');
    return undefined;
  }

  // the list of notes redrawn, and the sign-off's open notes pill with it
  function notesChanged() {
    renderNotes();
    renderSections();
    if (docs.open?.gate) renderGate();
  }

  // Apply: the note as a request (at the approval gate, back to editing first: the note stays, queued,
  // until the writer has answered it); Edit: the note in the text box to rework; Dismiss: the note
  // leaves the list
  async function onNote(action, i) {
    const o = docs.open;
    const n = o?.notes[i];
    if (!n || n.queued) return;
    if (action === 'apply') {
      if (o.gate?.edit) return applyNote(n);
      if (!o.runId) return undefined;
      n.queued = true;
      o.pendingNotes.push(n);
      notesChanged();
      if (o.gate && !yesNoGate(o.gate)) await answerGate('revise');
      return undefined;
    }
    const at = o.notes.indexOf(n);
    o.notes = o.notes.filter((x) => x !== n);
    if (action === 'dismiss') { // #329 Discard: Undo puts the note back at its place
      showToast(t('docs.note_discarded'), n.text, null, null, { action: { label: t('common.undo'), run: () => {
        if (docs.open !== o || o.notes.includes(n)) return;
        o.notes = [...o.notes.slice(0, at), n, ...o.notes.slice(at)];
        notesChanged();
      } } });
    }
    if (action === 'edit') {
      o.selection = noteSelection(n);
      setDrawer(true); // #325 the text box is in the drawer, closed by default
      if (docs.chat?.input) { docs.chat.input.value = n.text; docs.chat.input.focus?.(); }
      renderChip();
      if (o.gate && !o.gate.edit && !yesNoGate(o.gate)) await answerGate('revise');
    }
    return notesChanged();
  }

  // a note sent as a request: it leaves the list once the writer's change is in, else it stays with the error
  async function applyNote(n) {
    const o = docs.open;
    o.mode = 'now';
    o.selection = noteSelection(n);
    renderChip();
    const res = await sendFromView(noteRequest(n));
    n.queued = false;
    if (res?.ok === false) editorError(res.error);
    else o.notes = o.notes.filter((x) => x !== n);
    notesChanged();
  }

  // ---- the gates ----------------------------------------------------------------------------------
  // #671 the sign-off panel of mock-5: the review and unreviewed pills, the front matter the gate
  // writes, the next steps (nothing starts before their own click) and its three answers
  function signoffHtml(o, g, wait) {
    return DocsPanels.signoff({
      doc: o.doc, file: docFile(o.doc), from: o.data?.status, to: acceptedStatus(o.doc),
      score: o.score, open: o.notes.length, pending: toReviewIds(o).length,
      message: g.message, versions: versionOf(o), wait, accept: o.signoffAccept,
    });
  }

  function renderGate() {
    const o = docs.open;
    const box = $('#docs-gate');
    if (!o || !box) return;
    const status = o.data?.status;
    const g = o.gate;
    o.signoffAccept = signoff.acceptLabel(o); // #331 a plan's accept names its issues and the roadmap stage
    o.signoffFiled = signoff.filed(o); // #331 its issues filed at sign-off: the last stage, no "Create the issues"
    let html = '';
    let note = ''; // #325 the next step bar's status line when the step is not off
    // a request still in flight: its commit lands before the gate is answered (#263 the tooltip says so)
    const wait = o.requesting || o.answering ? ` disabled title="${esc(t('docs.primary_wait_request'))}"` : '';
    if (g?.edit) {
      html = ''; // #325: Send to review is the next step bar's
    } else if (g && DocsPrimary.yesNoGate(g)) {
      // merge_blocked: the local merge failed, a yes/no gate (try again, stop as failed); #322 the bar says why they are off
      if (wait) note = t('docs.primary_wait_request');
      html = `
        <p class="muted small docs-gate-message" title="${esc(g.message || '')}">${esc(g.message || '')}</p>
        <button type="button" class="btn" data-testid="doc-gate-retry" data-docs-gate="yes"${wait}>${t('docs.retry_the_merge')}</button>
        <button type="button" class="btn ghost" data-testid="doc-gate-stop" data-docs-gate="no"${wait}>${t('docs.stop_as_failed')}</button>`;
    } else if (g && o.doc === 'plan') {
      html = signoffHtml(o, g, wait); // #331 a plan's sign-off previews its issues
    } else if (g) {
      // #329 no sign-off panel over the document: the accept is the bar's, Back to editing / Stop secondary
      if (wait) note = t('docs.primary_wait_request');
      html = DocsPanels.gateAnswers({ from: o.data?.status, to: acceptedStatus(o.doc), message: g.message, wait });
    } else if (o.doc === 'maintain') {
      html = ''; // #650 the Monitor and the Night watch write it, no writer run
    } else if (DocsPrimary.atLastStage(o, docs.items)) {
      html = `<p class="muted small" data-testid="doc-last-stage">${t('docs.last_stage')}</p>`; // #263
    } else if (o.doc === 'spec' && signedOff(status)) {
      html = `
        <button type="button" class="btn" data-docs-next="backlog">${t('docs.create_epic_and_phase_issues')}</button>
        <button type="button" class="btn" data-docs-next="roadmap">${t('docs.start_the_build')}</button>`;
    } else if (o.starting || o.runId) {
      note = t('docs.the_writer_is_working'); // #325 the bar's status line says it
    } else if (status !== acceptedStatus(o.doc)) {
      html = `<button type="button" class="btn" data-testid="docs-start-writer" data-docs-start>${t('docs.edit_with_the_writer')}</button>`;
    }
    box.innerHTML = `${signoff.html(o)}<div class="row docs-gate-panel">${html}</div>${DocsPanels.nextStepBar(DocsPrimary.primaryAction(o, docs.items), note, review.remaining())}`; // i18n-ignore
    renderToolbar();
    renderQueue();
    renderChip();
    docs.chat?.refresh?.();
  }

  const yesNoGate = (g) => DocsPrimary.yesNoGate(g);
  async function answerGate(choice) {
    const o = docs.open;
    const g = o?.gate;
    if (!g || o.answering || o.requesting) return;
    o.answering = true;
    renderGate(); // #322 its answers off, with the reason, while this one is on its way
    try {
      const yesNo = yesNoGate(g);
      // the SDLC gate: the front matter changes and commits before the run hears accept; #331 a plan's sign-off choices first
      if (choice === 'accept' && !yesNo) await signoff.choose(o).then(() => api.acceptDoc(docs.projectId, o.item, o.doc, o.runId));
      await api.resolveApproval(g.approval_id, yesNo ? choice === 'yes' : choice, signoff.feedback(o, choice), o.runId);
      if (o.gate === g) o.gate = null;
      await reload();
    } catch (e) { editorError(errMsg(e)); } finally {
      o.answering = false;
      if (docs.open === o) renderGate(); // a failed answer gives the gate back (#322)
    }
  }

  // #263 what the primary action does (DocsPrimary.click)
  const primaryHandlers = (o) => ({ answer: answerGate, issues: () => proposeIssues(o.item), open: (doc) => openDoc(o.item, doc, DocsList.runOf(docs.items.find((i) => i.item === o.item), doc)), write: (doc) => startDoc(o.item, doc, o.title),
    record: () => decisions.record(), applyNotes, accept: () => DocsPrimary.acceptWithoutRun(o, docs.projectId, { refresh, reload, render: renderGate, error: editorError }) });

  // #671 Stop at the sign-off gate: the run stops after a confirmation (nothing is signed off)
  async function stopRun() {
    const o = docs.open;
    if (!o?.runId) return;
    if (!(await confirmDialog(t('docs.stop_the_run'), t('docs.stop_the_run_message'), t('docs.stop')))) return;
    try { await api.stopRun(o.runId); } catch (e) { editorError(errMsg(e)); }
  }

  // the toolbar's Markdown source: the whole file, then back to the chosen section
  function toggleSource() {
    const o = docs.open;
    o.source = !o.source;
    renderToolbar();
    renderSections();
    renderReader();
    decisions.render(); renderGate(); // #327 no cards over the Markdown source
  }

  // the writer panel's controls (Apply now / Queue, Attach image, the queue): true when the click was one of them
  function onWriterClick(el, o) {
    const mode = el('[data-docs-mode]');
    if (mode) { o.mode = mode.dataset.docsMode === 'queue' ? 'queue' : 'now'; syncMode(); docs.chat?.refresh?.(); return true; }
    if (el('[data-docs-attach]')) { $('#docs-attach-file')?.click(); return true; }
    if (el('[data-docs-queue-apply]')) { applyQueue(); return true; }
    const qr = el('[data-docs-queue-remove]');
    if (qr) { o.queue = o.queue.filter((_, i) => i !== Number(qr.dataset.docsQueueRemove)); renderQueue(); return true; }
    return false;
  }

  function onEditorClick(e) {
    const el = (sel) => e.target.closest(sel);
    const o = docs.open;
    if (el('[data-docs-back]')) return closeDoc();
    if (!o) return undefined;
    // #329 a note's Apply / Edit / Discard first: the note itself carries data-docs-section (the section it is pinned to)
    for (const action of ['apply', 'edit', 'dismiss']) {
      const note = el(`[data-docs-note-${action}]`);
      if (note) return onNote(action, Number(note.getAttribute(`data-docs-note-${action}`)));
    }
    const section = el('[data-docs-section]'); // #325 a section item, a previous / next link
    if (section) return chooseSection(section.dataset.docsSection);
    if (el('[data-docs-writer-toggle]')) return setDrawer(!drawerOpen());
    if (el('[data-docs-unselect]')) { o.selection = null; renderChip(); return docs.chat?.refresh?.(); }
    const undo = el('[data-docs-undo]');
    if (undo) return undoChange(undo.dataset.docsUndo);
    const reviewed = el('[data-docs-reviewed]');
    if (reviewed) return markReviewed(reviewed.dataset.docsReviewed);
    const adjust = el('[data-docs-adjust]'); // #326 Ask for an adjustment
    if (adjust) return review.adjust(adjust.dataset.docsAdjust);
    if (decisions.click(el)) return undefined; // #327 an option, "Other", Accept all recommendations
    const primary = el('[data-docs-gate], [data-docs-primary]');
    if (primary) return DocsPrimary.click(primary, primaryHandlers(o));
    if (el('[data-docs-stop]')) return stopRun();
    if (signoff.click(el)) return undefined; // #331 the issues' language, the roadmap stage, the done state's buttons
    if (el('[data-docs-start]')) return startWriter();
    const next = el('[data-docs-next]');
    if (next?.dataset.docsNext === 'backlog') return proposeIssues(o.item);
    if (next) return showView(next.dataset.docsNext);
    const tab = el('[data-docs-tab]');
    if (tab) { o.tab = tab.dataset.docsTab; o.selection = o.tab === 'edit' ? o.selection : null; renderToolbar(); renderReader(); review.render(); decisions.render(); renderGate(); renderDiff(); renderChip(); return docs.chat?.refresh?.(); }
    const lang = el('[data-docs-lang]');
    if (lang) { o.lang = lang.dataset.docsLang; o.selection = null; renderToolbar(); renderSections(); review.render(); decisions.render(); renderChip(); return renderReader(); }
    if (el('[data-docs-toc]')?.dataset.docsToc === 'source') return toggleSource();
    const step = el('[data-docs-step-open]');
    if (step) {
      const it = docs.items.find((i) => i.item === o.item);
      const doc = step.dataset.docsStepOpen;
      return openDoc(o.item, doc, DocsList.runOf(it, doc));
    }
    if (onWriterClick(el, o)) return undefined;
    const change = el('[data-docs-change]');
    if (change) { o.changeOpen = change.dataset.docsChange; o.tab = 'diff'; o.selection = null; renderToolbar(); review.render(); decisions.render(); renderGate(); renderChip(); return renderChanges(); }
    return undefined;
  }

  // ---- the run's events ---------------------------------------------------------------------------
  async function onRunEvent(ev) {
    const o = docs.open;
    if (!o || !ev) return;
    if (o.starting && !o.runId) { docs.early.push(ev); return; }
    if (ev.run_id !== o.runId) return;
    if (ev.type === 'step.finished' && ev.step_id === 'draft') {
      // the service wrote the draft into the run's worktree (channels/docs.js): read it again
      if (ev.output?.reply) o.messages = [...o.messages, { role: 'agent', text: ev.output.reply }];
      docs.chat?.setMessages(o.messages);
      await reload();
    } else if (ev.type === 'step.started' && !o.data) {
      await reload(); // the new document's skeleton, written at the run's first step
    } else if (ev.type === 'step.finished' && ev.step_id === 'review' && ev.output) {
      o.notes = Array.isArray(ev.output.notes) ? ev.output.notes : [];
      o.checks = Array.isArray(ev.output.checks) ? ev.output.checks : [];
      o.score = ev.output.score;
      renderNotes();
      renderSections();
    } else if (ev.type === 'approval.requested') {
      o.gate = ev;
      if (!ev.edit) setDrawer(false); // #325 the sign-off's answers and the next step lead, the chat waits
      renderGate();
      renderHead();
      // the review notes applied at the approval gate: sent now that the writer waits again
      if (ev.edit && o.pendingNotes.length) { const list = o.pendingNotes; o.pendingNotes = []; for (const n of list) await applyNote(n); }
      if (ev.edit) await decisions.flush(); // #327 the decisions recorded before the writer ran
    } else if (ev.type === 'approval.resolved') {
      if (o.gate?.approval_id === ev.approval_id) o.gate = null;
      renderGate();
    } else if (DocsList.RUN_ENDED.includes(ev.type)) {
      DocsPrimary.forgetRun(o, docs.items); // #263 and the list read again
      o.gate = null; o.pendingDecisions = null; // #327 ended before its edit gate: "Record N decisions" usable again
      renderGate();
      await refresh();
      await reload();
    }
  }

  // #671 the writer panel of mock-2: the selection, Apply now or Queue and Attach image beside Send
  function mountChat() {
    if (!window.AgentChat?.create) return;
    docs.chat = window.AgentChat.create($('#docs-chat'), {
      agent: t('docs.writer'),
      agentId: 'writer',
      placeholder: t('docs.say_what_to_change'),
      pasteImages: true,
      classes: { form: 'docs-chat-form' },
      send: (text, attachments) => sendRequest(text, attachments),
      canSend: () => !!(docs.open?.selection && !docs.open.answering && (docs.open.mode === 'queue' ? docs.open.data : docs.open.gate?.edit)),
      inputEnabled: () => !!(docs.open?.mode === 'queue' ? docs.open?.data : docs.open?.gate?.edit),
      sendTitle: () => sendWhy(docs.open), // #322 a disabled Send says what it waits for
      emptyHtml: () => `<p class="muted small">${t('docs.the_writer_answers_here')}</p>`,
    });
    const compose = docs.chat.slot?.('compose');
    if (compose) compose.innerHTML = '<div id="docs-chip" class="docs-chip-box"></div><div id="docs-queue" class="docs-queue"></div>'; // i18n-ignore
    const actions = docs.chat.slot?.('actions');
    if (actions) {
      actions.innerHTML = `
        <div class="seg sm docs-mode" role="group" aria-label="${t('docs.when_to_apply')}">
          <button type="button" id="docs-mode-now" class="active" aria-pressed="true" data-testid="doc-apply-now" data-docs-mode="now">${t('docs.apply_now')}</button>
          <button type="button" id="docs-mode-queue" aria-pressed="false" data-testid="doc-queue" data-docs-mode="queue">${t('docs.queue')}</button>
        </div>
        <button type="button" class="btn sm ghost" data-testid="doc-attach-image" data-docs-attach>${t('docs.attach_image')}</button>
        <input type="file" id="docs-attach-file" class="hidden" accept="image/*" multiple tabindex="-1" aria-hidden="true" />`;
      $('#docs-attach-file')?.addEventListener('change', (e) => { attachImages(e.target.files); e.target.value = ''; });
    }
  }

  // One document open in the editor, and a write-doc run followed from its events so far (the
  // screenshot seed's review state, scripts/screenshot/views/docs.js; a run resumed elsewhere).
  window.DocsActions = {
    openDoc: async (item, doc) => { showView('docs'); await openDoc(item, doc, null); },
    follow: async (runId, events = []) => {
      if (!docs.open) return;
      if (docs.open.runId !== runId) docs.open.diffs = {}; // #325 the changes read from that run's worktree
      docs.open.runId = runId;
      for (const ev of events) await onRunEvent({ run_id: runId, ...ev });
    },
  };

  // #649 "Write a document" on a Discovery card (views/discovery/discovery.js): the writer on a new intent named after the
  // card, in this editor; the run is the card's (DiscoveryRuns), its document comes back as a version → the run id.
  // #648 Enrich on a Backlog issue (views/backlog/backlog.js, `issue` { number, url, title }, `prompt`): the issue's spec
  window.writeDocForCard = async ({ projectId, cardId, title, issue = null, prompt = '' }) => {
    if (labScreenBlocked('docs')) return null; // #215: never a run while Documents is a hidden lab screen (the toast says why)
    let known = []; // #182 the card's folder of an earlier run (a second Enrich reopens the spec), else dated today
    try { known = ((projectId && (await api.listDocItems(projectId))) || []).map((i) => i.item); } catch { /* none known */ }
    const item = window.DocModel.itemFor(known, slugOf(issue ? `issue-${issue.number}-${title}` : title) || 'card'), doc = issue ? 'spec' : 'intent';
    const folder = (state.projects || []).find((p) => p.id === projectId)?.folder || null;
    const out = await runWriter(projectId, folder, { item, doc, title, prompt, issue });
    if (!out?.runId) return null; // the owner kept the ended run's work: no writer, no editor
    if (cardId) window.DiscoveryRuns?.started(out.runId, { projectId, cardId, source: 'write-doc', item, doc });
    if (projectId && window.CurrentProject?.get() !== projectId) window.CurrentProject?.set?.(projectId, { redraw: false }); // the header follows
    docs.projectId = projectId || docs.projectId; showView('docs');
    await openDoc(item, doc, out.runId, { creating: true, projectId });
    if (docs.open) docs.open.title = title;
    return out.runId;
  };

  registerView({
    id: 'docs',
    nav: {
      label: 'Documents', order: 112, group: 'plan' /* #351: a regular screen, no longer lab (#215) */, title: 'Write the intent and the spec of a work item with the writer',
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /><path d="M8 13h8M8 17h5" /></svg>',
    },
    markup: () => `
      <section id="view-docs" class="view hidden">
        <div id="docs-list-area" class="docs-list-area">
          <div class="docs-list-main">
            <div class="page-head">
              <div>
                <h1>${t('docs.documents')}</h1>
                <p id="docs-lead" class="muted docs-lead">${t('docs.lead', { folder: 'docs/work' })}</p>
              </div>
            </div>
            <section id="docs-new-item" class="docs-new-item" data-testid="docs-new-item" data-moment="idea" aria-labelledby="docs-new-heading"></section>
            ${DocsList.listBarHtml(docs.sort)}
            <div id="docs-list-tools" class="docs-list-tools"></div>
            <p id="docs-list-error" class="error small"></p>
            <div id="docs-list" class="docs-list" data-testid="docs-list" role="tabpanel"></div>
            <div id="docs-intents" class="docs-list hidden" data-testid="docs-intents" role="tabpanel"></div>
          </div>
        </div>
        ${DocsPanels.editorHtml()}
      </section>`,
    mount() {
      $('#docs-list').onclick = onListClick;
      $('#docs-list-area').addEventListener('click', onFilterClick);
      // #319 the New item composer: Start runs the writer (runWriter) and the list shows the new item first
      DocsNewItem.mount({
        start: async (req) => {
          if (!docs.projectId) throw new Error(t('docs.choose_a_project_in_the_header'));
          return runWriter(docs.projectId, projectFolder(), req);
        },
        changed: () => refresh(),
        open: (item, doc, runId) => openDoc(item, doc, runId),
        folder: () => docs.location?.folder || 'docs/work', // #259/#302 where the project's documents live
        items: () => docs.items,
      });
      $('#docs-intents').onclick = (e) => { const row = e.target.closest('[data-docs-intent]'); if (row) openIntent(row.dataset.docsIntent); };
      $('#docs-views').onclick = (e) => {
        const tab = e.target.closest('[data-docs-view]');
        if (!tab) return;
        docs.view = tab.dataset.docsView === 'intents' ? 'intents' : 'items';
        DocsList.applyView(docs.view);
      };
      DocsList.bindSort((sort) => { docs.sort = sort; renderList(); }); // #182 the Items' order
      $('#docs-editor').addEventListener('click', onEditorClick);
      // the page has no script of its own: the selection is read from here
      $('#docs-reader').addEventListener('load', () => {
        const doc = $('#docs-reader').contentDocument;
        doc?.addEventListener('mouseup', () => setTimeout(onReaderSelect, 0));
        doc?.addEventListener('keyup', () => onReaderSelect());
      });
      api.onEvent?.((ev) => { onRunEvent(ev); });
    },
    // the menu's Documents entry goes back to the list (with its Items/Intents tabs) from an open document
    fromMenu() {
      if (!docs.open) return;
      docs.open = null;
      $('#docs-editor-area').classList.add('hidden');
      $('#docs-list-area').classList.remove('hidden');
    },
    show: () => { DocsNewItem.render(); return docs.open ? reload() : refresh(); },
  });
})();
