// Backlog's New issue drawer (#403): the form a person writes an issue in, instead of the Start drawer.
// - open({ project, platform }): draws the drawer in the app shell once (role="dialog", data-testid="new-issue-drawer"),
//   titled "New issue", with where the issue goes ("in <project> · local backlog", or the platform's backlog), a labelled
//   "What needs to be done?" field (new-issue-text), the type as three radios (Feature feat, Fix fix, Other: the writer
//   picks it; new-issue-type), the Breaking change checkbox (new-issue-breaking), the workflow folded in "How the issue is
//   created" with "Use another workflow…" (new-issue-other-workflow: the Start drawer as before, the text carried over),
//   one primary Create issue (new-issue-create), Create and write another (new-issue-create-another) and Cancel;
// - Create files the issue as Backlog's New issue always did: the Start drawer's public API, openDrawer on the issue
//   workflow (issue.yaml) with the inputs (inputsFor: request, issue_type, breaking, git_platform with a repository)
//   then startRun ({ keepOpen } for Create and write another); start-drawer.js is not changed. A refused start (its
//   #start-error, or the base notice of #805) is left to the Start drawer, which shows it with every field.
// - inputsFor(form) and markup(opts) are pure (node: module.exports, for the renderer tests).
// Browser: window.BacklogNewIssue; uses app.js globals (openDrawer, startRun, closeDrawer, errMsg) when it runs there.
/* global errMsg */
(function (root) {
  const node = typeof module === 'object' && module.exports;
  const t = (...a) => (node ? require('@craftorio/shared/i18n') : root.I18n)?.t(...a) ?? a[0];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WORKFLOW = 'issue.yaml'; // the issue workflow (#648: issue-tracker.yaml became issue.yaml); was backlog.js ISSUE_TRACKER
  const issueTypes = () => (node ? require('@craftorio/shared/issue-types') : root.IssueTypes);
  // the radios: the issue_type input each sends ('' lets the writer pick it from the text, issue.yaml); named by the
  // issue types' catalog (IssueTypes.issueTypeName, as the type chip and the Start drawer's picker), Other by its own key
  const TYPES = ['feat', 'fix', ''];
  const typeName = (type) => (type ? issueTypes().issueTypeName(type) : t('backlog_new_issue.type_other'));

  /** The issue workflow's inputs for the form: { request, issue_type, breaking, git_platform? }. */
  function inputsFor({ text, type = '', breaking = false, platform = null }) {
    return { request: String(text || '').trim(), issue_type: type || '', breaking: !!breaking, ...(platform ? { git_platform: platform } : {}) };
  }

  /** Where the issue goes: "in <project> · local backlog" (no repository) or "· GitHub backlog". */
  const whereText = ({ projectName, platformLabel }) => t('backlog_new_issue.where', {
    project: projectName || '',
    backlog: platformLabel ? t('backlog_new_issue.platform_backlog', { platform: platformLabel }) : t('backlog_new_issue.local_backlog'),
  });

  /** The drawer's markup (closed): the backdrop, then the aside. */
  function markup({ projectName = '', platformLabel = null } = {}) {
    const radios = TYPES.map((type, k) => `<label class="bl-ni-type"><input type="radio" name="new-issue-type" value="${type}" data-testid="new-issue-type"${k === TYPES.length - 1 ? ' checked' : ''} /> <span>${esc(typeName(type))}</span></label>`).join('');
    return `
    <div id="ni-backdrop" class="drawer-backdrop hidden"></div>
    <aside id="ni-drawer" class="drawer bl-ni-drawer" role="dialog" aria-modal="true" aria-labelledby="ni-title" aria-hidden="true" data-testid="new-issue-drawer">
      <div class="drawer-head">
        <div>
          <h2 id="ni-title" class="drawer-title">${esc(t('backlog_new_issue.title'))}</h2>
          <div id="ni-where" class="muted small" data-testid="new-issue-where">${esc(whereText({ projectName, platformLabel }))}</div>
        </div>
        <button id="btn-ni-close" class="icon-btn" type="button" title="${esc(t('backlog.close_esc'))}" aria-label="${esc(t('backlog.close_esc'))}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>
        </button>
      </div>
      <form id="ni-form" class="drawer-body bl-ni-body" novalidate>
        <div class="field">
          <label for="ni-text">${esc(t('backlog_new_issue.what'))}</label>
          <textarea id="ni-text" rows="7" data-testid="new-issue-text" aria-describedby="ni-text-hint"></textarea>
          <div id="ni-text-hint" class="hint">${esc(t('backlog_new_issue.what_hint'))}</div>
        </div>
        <fieldset class="field bl-ni-types">
          <legend>${esc(t('issue_types.type'))}</legend>
          <div class="row">${radios}</div>
        </fieldset>
        <div class="field"><label class="check"><input type="checkbox" id="ni-breaking" data-testid="new-issue-breaking" /> <span>${esc(t('issue_types.breaking'))}</span></label></div>
        <details class="bl-ni-how" data-testid="new-issue-how">
          <summary class="small" data-testid="new-issue-how-toggle">${esc(t('backlog_new_issue.how'))}</summary>
          <p class="small muted">${esc(t('backlog.describe_a_problem_or_an_idea'))}</p>
          <p class="small"><span class="muted">${esc(t('backlog_new_issue.workflow'))}</span> <span class="mono">${WORKFLOW}</span></p>
          <button class="link-btn small" type="button" id="btn-ni-other" data-testid="new-issue-other-workflow">${esc(t('backlog_new_issue.other_workflow'))}</button>
        </details>
        <p id="ni-run-note" class="muted small" data-testid="new-issue-run-note"></p>
        <p id="ni-error" class="error small hidden" role="alert" data-testid="new-issue-error"></p>
        <p id="ni-status" class="muted small hidden" role="status" aria-live="polite" data-testid="new-issue-status"></p>
      </form>
      <div class="drawer-foot modal-actions">
        <button id="btn-ni-cancel" class="btn ghost" type="button">${esc(t('common.cancel'))}</button>
        <button id="btn-ni-another" class="btn ghost" type="button" data-testid="new-issue-create-another">${esc(t('backlog_new_issue.create_another'))}</button>
        <button id="btn-ni-create" class="btn primary" type="submit" form="ni-form" data-testid="new-issue-create">${esc(t('backlog_new_issue.create'))}</button>
      </div>
    </aside>`;
  }

  // ---- the drawer in the page ----------------------------------------------------------------
  const cur = { project: null, platform: null, busy: false };
  const $n = (sel) => document.querySelector(sel);

  function draw() {
    if ($n('#ni-drawer')) return;
    // #330 drawn through ViewRegistry.draw so a language change repaints it, as backlog.js draws the PO_DRAWER
    (root.ViewRegistry?.draw || ((box, html) => box.insertAdjacentHTML('beforeend', html())))($n('.shell'), () => markup());
    $n('#btn-ni-close').onclick = close;
    $n('#btn-ni-cancel').onclick = close;
    $n('#ni-backdrop').onclick = close;
    $n('#ni-form').onsubmit = (e) => { e.preventDefault(); submit(false); };
    $n('#btn-ni-another').onclick = () => submit(true);
    $n('#btn-ni-other').onclick = otherWorkflow;
    $n('#ni-drawer').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  }

  function say(id, text) {
    const el = $n(id);
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
  }

  /** Opens the drawer for a project ({ id, name, repo }); `platform`: { short, label } when it has a repository. */
  function open({ project, platform = null }) {
    if (!project) return;
    draw();
    Object.assign(cur, { project, platform: project.repo ? platform : null });
    $n('#ni-where').textContent = whereText({ projectName: project.name, platformLabel: cur.platform?.label || null });
    // #69: says whether the issue's run is real (the CLI subscriptions) or simulated, as the Start drawer's #start-real-note
    $n('#ni-run-note').textContent = typeof simulationMode === 'function' && simulationMode() ? t('backlog_po.note_simulated') : t('start_drawer.real_run_note');
    say('#ni-error', '');
    say('#ni-status', '');
    $n('#ni-drawer').classList.add('open');
    $n('#ni-drawer').setAttribute('aria-hidden', 'false');
    $n('#ni-backdrop').classList.remove('hidden');
    setTimeout(() => $n('#ni-text')?.focus({ preventScroll: true }), 200);
  }

  function close() {
    if (!$n('#ni-drawer')) return;
    $n('#ni-drawer').classList.remove('open');
    $n('#ni-drawer').setAttribute('aria-hidden', 'true');
    $n('#ni-backdrop').classList.add('hidden');
    $n('#btn-bl-new-issue')?.focus({ preventScroll: true });
  }

  const readForm = () => inputsFor({
    text: $n('#ni-text').value,
    type: /** @type {HTMLInputElement | null} */ ($n('#ni-drawer input[name="new-issue-type"]:checked'))?.value || '',
    breaking: $n('#ni-breaking').checked,
    platform: cur.platform?.short || null,
  });

  function setBusy(busy) {
    cur.busy = busy;
    for (const id of ['#btn-ni-create', '#btn-ni-another']) $n(id).disabled = busy;
  }

  // the Start drawer still open after the start (its error, or the base notice): it shows the problem with every field
  const startRefused = () => !!$n('#start-error')?.textContent || !!$n('[data-testid="start-base-notice"]');

  async function submit(keepOpen) {
    if (cur.busy || !cur.project) return;
    const inputs = readForm();
    say('#ni-status', '');
    if (!inputs.request) { say('#ni-error', t('backlog_new_issue.empty')); $n('#ni-text').focus({ preventScroll: true }); return; }
    say('#ni-error', '');
    setBusy(true);
    try {
      await root.openDrawer({ workflow: WORKFLOW, project: cur.project.id, inputs });
      // the issue workflow missing from the workspace: the Start drawer fell back to another one; it stays open to show it
      if (/** @type {HTMLSelectElement | null} */ ($n('#wf-select'))?.value !== WORKFLOW) { close(); return; }
      await root.startRun({ keepOpen });
      if (startRefused()) { close(); return; }
      /** @type {HTMLFormElement} */ ($n('#ni-form')).reset(); // started: the next New issue opens empty (text, type, breaking)
      if (!keepOpen) { close(); return; }
      root.closeDrawer?.();
      say('#ni-status', t('backlog_new_issue.started'));
      $n('#ni-text').focus({ preventScroll: true });
    } catch (e) {
      say('#ni-error', typeof errMsg === 'function' ? errMsg(e) : String(e?.message || e));
    } finally { setBusy(false); }
  }

  // "Use another workflow…": the Start drawer as New issue opened it before #403 (#277 type picker), the text carried over
  function otherWorkflow() {
    const { request, git_platform: platform } = readForm();
    close();
    root.openDrawer({ workflow: WORKFLOW, project: cur.project.id, inputs: { ...(request ? { request } : {}), ...(platform ? { git_platform: platform } : {}) } })
      .then(() => root.BacklogIssueType?.attachPicker());
  }

  const api = {
    close,
    inputsFor,
    markup,
    open,
    TYPES,
  };
  if (node) module.exports = api;
  else root.BacklogNewIssue = api;
})(typeof window !== 'undefined' ? window : globalThis);
