// @ts-check
// Backlog › New issue (#403): the drawer a person writes an issue in, instead of the Start workflow drawer.
// A role="dialog" (data-testid="new-issue-drawer") headed "New issue", naming the project and the backlog kind
// ("in demo-app · local backlog"), with a labelled "What needs to be done?" field (data-testid="new-issue-request"),
// the type as radios Feature / Fix / Other (backlog-issue-type.js typeRadiosHtml, data-testid="issue-type-picker",
// the request's suggestion checked until the person picks one), "Breaks compatibility"
// (data-testid="issue-breaking-checkbox"), the workflow folded in "How the issue is created" with "Use another
// workflow" (data-testid="new-issue-other-workflow": the Start drawer on the issue workflow, as before #403), one
// primary "Create issue" (data-testid="new-issue-create"), "Create and write another"
// (data-testid="new-issue-create-another") and Cancel (data-testid="new-issue-cancel").
// Create starts the same run as before through the Start drawer's public API (start-drawer.js openDrawer, then
// startRun, called when clicked): the issue workflow for the project, with request, issue_type, breaking and, for a
// project with a repository, git_platform. "Create and write another" keeps this drawer open with an empty field.
// A start error shows here (data-testid="new-issue-error"), as does a workspace without the issue workflow (nothing
// starts); a base notice (#805) is left to the Start drawer, this drawer closes. The root (#ni-root) is created once
// with its delegated listeners; a second click while starting is ignored; Tab stays inside the dialog.
// backlog.js calls window.BacklogNewIssue.open({ project, platform, kind, workflow, onOtherWorkflow }).
/* global closeDrawer, errMsg, esc, openDrawer, startRun, t */
(() => {
  let ctx = null; // the open call's options
  let picked = false; // the person chose a type by hand: the request's suggestion stops following the text
  const $n = (sel) => document.querySelector(sel);

  function box() {
    let el = $n('#ni-root');
    if (!el) {
      ($n('.shell') || document.body).insertAdjacentHTML('beforeend', '<div id="ni-root"></div>');
      el = $n('#ni-root');
      if (el) wire(el);
    }
    return el;
  }

  const html = ({ project, kind }) => `
    <div id="ni-backdrop" class="drawer-backdrop"></div>
    <aside id="ni-drawer" class="drawer open ni-drawer" role="dialog" aria-modal="true" aria-labelledby="ni-title" aria-hidden="false" data-testid="new-issue-drawer">
      <div class="drawer-head">
        <div>
          <h2 id="ni-title" class="drawer-title">${esc(t('backlog.new_issue_title'))}</h2>
          <div class="muted small ni-where" data-testid="new-issue-where">${esc(t('backlog.new_issue_where', { project: project.name, kind }))}</div>
        </div>
        <button type="button" class="icon-btn" data-ni-close aria-label="${esc(t('backlog.close_esc'))}" title="${esc(t('backlog.close_esc'))}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>
        </button>
      </div>
      <div class="drawer-body">
        <div class="field">
          <label for="ni-request">${esc(t('backlog.new_issue_what'))}</label>
          <textarea id="ni-request" rows="6" data-testid="new-issue-request"></textarea>
        </div>
        <div class="field">
          <span class="ni-label">${esc(t('backlog.new_issue_type'))}</span>
          ${window.BacklogIssueType.typeRadiosHtml('ni-type', '')}
        </div>
        <div class="field bl-breaking-field">
          <label><input type="checkbox" id="ni-breaking" data-testid="issue-breaking-checkbox" /> ${esc(t('backlog.new_issue_breaking'))}</label>
        </div>
        <details class="ni-how" data-testid="new-issue-how">
          <summary>${esc(t('backlog.new_issue_how'))}</summary>
          <p class="muted small">${esc(t('backlog.describe_a_problem_or_an_idea'))}</p>
          <button type="button" class="link-btn small" data-testid="new-issue-other-workflow">${esc(t('backlog.new_issue_other_workflow'))}</button>
        </details>
      </div>
      <div class="drawer-foot">
        <p id="ni-error" class="error small hidden" role="alert" data-testid="new-issue-error"></p>
        <div class="ni-foot">
          <button type="button" class="btn ghost" data-ni-close data-testid="new-issue-cancel">${esc(t('common.cancel'))}</button>
          <button type="button" class="btn" data-testid="new-issue-create-another">${esc(t('backlog.new_issue_create_another'))}</button>
          <button type="button" class="btn primary" data-testid="new-issue-create">${esc(t('backlog.new_issue_create'))}</button>
        </div>
      </div>
    </aside>`;

  const field = () => $n('#ni-request');
  const radios = () => [.../** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('#ni-drawer input[name="ni-type"]'))];
  const byTestId = (id) => $n(`#ni-drawer [data-testid="${id}"]`);

  function check(value) {
    for (const r of radios()) r.checked = r.value === value;
  }

  function showError(text) {
    const el = $n('#ni-error');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
  }

  function setBusy(busy) {
    for (const id of ['new-issue-create', 'new-issue-create-another']) {
      const b = byTestId(id);
      if (b) b.disabled = busy;
    }
  }

  function close() {
    const root = $n('#ni-root');
    if (root) root.innerHTML = '';
    const back = ctx?.returnFocus;
    ctx = null;
    back?.focus?.({ preventScroll: true });
  }

  // the run's inputs, as newIssue() sent them before #403: git_platform for a project with a repository; with none,
  // emptied, so the Start drawer's hidden field (#39) does not send its default (the engine records `local`);
  // spec and related emptied too (their workflow defaults), so values the Start drawer remembers from an earlier
  // use never ride along unseen
  function inputs() {
    const type = radios().find((r) => r.checked)?.value || '';
    return {
      related: '',
      spec: '',
      request: field().value,
      issue_type: type,
      breaking: !!$n('#ni-breaking')?.checked,
      git_platform: ctx.platform || '',
    };
  }

  // Create: the Start drawer's own start, on the issue workflow and the project; `another` keeps this drawer open.
  // `busy` guards a second click while the first one is still starting (one click, one run). `mine` is this open's
  // ctx: after each await, a drawer closed (or closed and reopened) meanwhile is left alone
  let busy = false;
  // a start that outlived its drawer: closed and not reopened, the Start drawer this create() opened is closed too,
  // unless it shows something the person must see (an error, the base question of #805)
  function stale(mine) {
    if (ctx === mine) return false;
    if (!ctx && !$n('#start-error')?.textContent && !$n('[data-testid="start-base-notice"]')) closeDrawer();
    return true;
  }
  async function create(another) {
    if (!ctx || busy) return;
    if (!field().value.trim()) { showError(t('backlog.new_issue_empty')); field().focus({ preventScroll: true }); return; }
    const mine = ctx;
    showError('');
    busy = true;
    setBusy(true);
    try {
      await openDrawer({ workflow: mine.workflow, project: mine.project.id, inputs: inputs() });
      if (stale(mine)) return;
      // a workspace without the issue workflow: the Start drawer fell back to another one, never start it unseen
      if (/** @type {HTMLSelectElement | null} */ ($n('#wf-select'))?.value !== mine.workflow) {
        closeDrawer();
        showError(t('backlog.new_issue_no_workflow', { workflow: mine.workflow }));
        return;
      }
      await startRun(another ? { keepOpen: true } : {});
      if (stale(mine)) return;
      const failed = $n('#start-error')?.textContent || '';
      if (failed) { closeDrawer(); showError(failed); return; }
      // the Start drawer asks about a base behind origin (#805): nothing started, it keeps the request and asks
      if ($n('[data-testid="start-base-notice"]')) { close(); return; }
      if (another && $n('#start-info')?.textContent) {
        closeDrawer();
        field().value = '';
        picked = false;
        check('');
        $n('#ni-breaking').checked = false;
        field().focus({ preventScroll: true });
        return;
      }
      // started (the Start drawer closed and shows the run), or the Start drawer asks about the base (#805)
      close();
    } catch (e) {
      if (stale(mine)) return;
      closeDrawer();
      showError(errMsg(e));
    } finally {
      // a reopened drawer has its own busy state (open() resets it)
      if (ctx === mine) {
        busy = false;
        setBusy(false);
      }
    }
  }

  // inside a collapsed <details>, only its summary can take focus
  function folded(el) {
    for (let p = el.parentNode; p; p = p.parentNode) {
      if (p.localName === 'details' && !(/** @type {HTMLDetailsElement} */ (p)).open) {
        return !(el.localName === 'summary' && el.parentNode === p);
      }
    }
    return false;
  }

  // Tab stays inside the dialog (aria-modal), as file-view.js and image-viewer.js
  function trapFocus(e) {
    const drawer = $n('#ni-drawer');
    if (!drawer) return;
    /** @type {HTMLElement[]} */
    const list = [...drawer.querySelectorAll('button:not([disabled]), textarea, input, summary')]
      .filter((el) => !folded(el))
      .map((el) => /** @type {HTMLElement} */ (el));
    e.preventDefault();
    if (!list.length) return;
    const i = list.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    const next = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i + 1) % list.length;
    list[next].focus({ preventScroll: true });
  }

  // the root lives for the session and only its content is replaced: its delegated listeners are bound once (box)
  function wire(root) {
    root.addEventListener('input', (e) => {
      const req = e.target?.closest?.('#ni-request');
      if (req && !picked) check(window.BacklogIssueType.typeChoice(req.value));
    });
    root.addEventListener('change', (e) => {
      const r = e.target?.closest?.('input[name="ni-type"]');
      if (!r) return;
      picked = true;
      check(r.value);
    });
    root.addEventListener('click', (e) => {
      const el = e.target?.closest?.('button, #ni-backdrop');
      if (!el) return;
      const id = el.getAttribute('data-testid');
      if (el.id === 'ni-backdrop' || el.hasAttribute('data-ni-close')) close();
      else if (id === 'new-issue-create') create(false);
      else if (id === 'new-issue-create-another') create(true);
      else if (id === 'new-issue-other-workflow') { const other = ctx?.onOtherWorkflow; close(); other?.(); }
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') trapFocus(e);
      else if (e.key === 'Escape') { e.stopPropagation?.(); close(); }
    });
  }

  /** @param {{ project: { id: string, name: string }, platform?: string | null, kind: string, workflow: string, onOtherWorkflow?: () => void }} opts */
  function open(opts) {
    if (!opts?.project) return;
    const root = box();
    ctx = { ...opts, returnFocus: document.activeElement };
    picked = false;
    busy = false; // a start left pending by a closed drawer never blocks this one
    root.innerHTML = html(opts);
    setTimeout(() => field()?.focus({ preventScroll: true }), 0);
  }

  window.BacklogNewIssue = {
    close,
    open,
  };
})();
