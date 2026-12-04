// @ts-check
/* global api */
// The Security tab of a project's page (#153, phase 1 #154): security tools run on the project, free and
// deterministic (no AI cost), and their results as findings that become issues and roadmap items, like the
// Quality tab's. Reads security:tools and security:findings, draws them with project-security-view.js:
// before any run the tools that apply as cards; after, the open findings per severity, the tools in a line
// (opened: every tool with its state) and the findings with their filters (severity, state, tool; kept while
// the page is open).
// - Run / Run all / Update the stale ones: security:run; while it runs the tools are read again every
//   POLL_MS (each one's Running / Queued) and the findings of the earlier run stay, dimmed.
// - Install (a tool that is not installed): its command behind the run-command confirmation
//   (command-hint.js, data-run-command); the tools are read again when that terminal ends. #196: a tool Craftorio
//   downloads itself (OSV-Scanner, gitleaks on Linux and macOS without Homebrew): security:installTool at once,
//   its progress on the row, the tools read again after it (installed, or the prose with the download's error).
// - Create issue / Create issue and prioritize / Prioritize: security:createIssue (the findings one fix
//   closes go into one issue); "Create issues (n)": every finding shown without an issue, not prioritized.
//   #159: prioritized on the Security workflow. #161: with Settings' Product Owner mode the prioritized issue waits
//   for the Product Owner instead (po-queue.js's box above the findings counts them and plans them).
// - #170 packages (security:packages) above the findings: "Create issue and prioritize the package":
//   security:createPackageIssue (one issue, one roadmap item, the findings still checked); a finding unchecked in a
//   package stays out; the findings selected in the list ("Make a package") become a package made by hand.
//   #255: a package shows its first findings until "Show n more" (cur.expanded, kept while the page is open, across
//   the polling's redraws); "Uncheck all" / "Check all" act on all its findings, folded or not.
//   #158: on a public repository the issue is a local one; "Advisory" (GitHub) files a private security advisory
//   draft instead; the card says where it went and why (project-security-view.js filedWhere).
// - Details: the problem, the suggested fix and "Accept the risk" (a reason and a term: security:acceptRisk;
//   Reopen: security:reopen).
// - #256: a code or secret finding's file:line reads the file (projects:read-file) into a read-only view above
//   the findings (project-security-file.js), scrolled to the clicked finding's lines; "Show on the map" is
//   project.js's (data-pv-goto).
// Mounted by project.js in the Security tab (#project-security). onData(cb) tells project.js the tab's
// count ({ id, open, worst }); summary(id) reads the same for the Summary's card. Uses app.js globals (api,
// esc, errMsg, showToast, t) and onSuggestedCommandExit (command-hint.js).
(function () {
  const POLL_MS = 2000;
  const V = () => window.ProjectSecurityView;
  // { id, box, tools, view, packages, error, busy, creating, toolsOpen, filter, open: Set, risk, timer, update,
  //   unselected: Map<package key, Set<finding id>>, selected: Set<finding id>, made: finding ids,
  //   installing: Set<tool id> (#196), expanded: Set<package key> (#255: the packages showing every finding),
  //   file: the file a finding opened (#256: { file, findingId, loading, text, missing, truncated, binary, error, scrollTop }) }
  let cur = null;
  let onDataCb = null;

  const model = () => ({
    tools: cur.tools?.tools || [], lastRun: cur.view?.lastRun || null, ran: !!cur.view?.ran, view: cur.view,
    busy: cur.busy || !!cur.tools?.running, creating: cur.creating, toolsOpen: cur.toolsOpen, filter: cur.filter, open: cur.open, risk: cur.risk,
    packages: cur.packages, unselected: cur.unselected, selected: cur.selected, made: cur.made, installing: cur.installing,
    expanded: cur.expanded,
  });

  function bodyHtml() {
    if (cur.error) return `<div class="usage-unavailable" role="alert">${t('project_security.could_not_read')} ${esc(cur.error)}</div>`;
    if (!cur.tools || !cur.view) return `<p class="small muted" role="status">${t('project_security.loading')}</p>`;
    const m = model();
    // #169: the last run's note when it could not update the default branch
    // #161: the issues waiting for the Product Owner (po-queue.js)
    const note = V().updateNote(cur.update) + (window.PoQueue?.html(cur.id, 'security') || '');
    // #203: a finding filed from a run's code review is listed even when no tool has run yet
    if (!m.ran && !m.busy && !cur.view.findings?.length) return `${V().toolbar(m)}${note}${V().first(m)}`;
    // #256: the file a finding opened, read-only, above the findings
    const file = cur.file ? window.ProjectSecurityFile.html(cur.file, m) : '';
    return `${V().toolbar(m)}${note}${V().tiles(cur.view.counts)}${V().tools({ ...m, toolsOpen: m.toolsOpen || m.busy })}${V().packages(m)}${file}${V().findings(m)}`;
  }

  // #256: opens finding `findingId`'s file (projects:read-file) in the tab's read-only view, scrolled to its lines
  async function openFile(findingId) {
    const f = (cur.view?.findings || []).find((x) => x.id === findingId);
    if (!f?.file) return;
    const c = cur;
    /** @type {{ file: string, findingId: string, loading: boolean, text: string, missing: boolean, error: string | null, scrollTop?: number }} */
    const state = { file: f.file, findingId, loading: true, text: '', missing: false, error: null };
    c.file = state;
    render();
    try {
      // a file with a secret finding comes with the engine's baseline redaction, and is masked again when drawn
      const redact = window.ProjectSecurityFile.findingsOf(c, f.file, findingId).secrets.length > 0;
      const out = await api.readProjectFolderFile({ projectId: c.id, file: f.file, ...(redact ? { redact } : {}) });
      Object.assign(state, { text: out?.text || '', missing: !!out?.missing, truncated: !!out?.truncated, binary: !!out?.binary });
    } catch (e) {
      state.error = errMsg(e);
    }
    state.loading = false;
    // another finding opened, or another project shown, meanwhile
    if (cur !== c || c.file !== state) return;
    render();
    const focused = c.box.querySelector('[data-testid="security-file-line"][data-focused="true"]') || c.box.querySelector('[data-testid="security-file-view"]');
    focused?.scrollIntoView?.({ block: 'center' });
  }

  function render() {
    if (!cur?.box) return;
    // the reason being typed survives a re-render
    const typed = cur.risk ? cur.box.querySelector(`[data-psec-reason="${cur.risk.id}"]`)?.value : undefined;
    if (typed != null) cur.risk.reason = typed;
    // #256: the open file's code keeps its scroll across a re-render (the poll, a filter, More, a risk...)
    const code = cur.box.querySelector('.psec-file-code-box');
    if (code && cur.file) cur.file.scrollTop = code.scrollTop;
    cur.box.innerHTML = `<section class="psec" data-testid="security-section" aria-label="${t('project.tab_security')}">${bodyHtml()}</section>`;
    const again = cur.file?.scrollTop ? cur.box.querySelector('.psec-file-code-box') : null;
    if (again) again.scrollTop = cur.file.scrollTop;
  }

  const told = (c) => onDataCb?.({ id: c.id, open: c.view?.counts?.open || 0, worst: c.view?.counts?.worst || null, ran: !!c.view?.ran });

  async function load({ toolsOnly = false } = {}) {
    const c = cur;
    try {
      // #170: the packages with the findings; a service without them still shows the findings, a read that fails
      // says so in a toast (the findings stay)
      const packagesOf = () => (typeof api.securityPackages === 'function'
        ? api.securityPackages({ projectId: c.id }).then((r) => r?.packages || []).catch((e) => { showToast(t('project_security.could_not_read_packages'), errMsg(e)); return []; })
        : []);
      const [tools, view, packages] = await Promise.all([
        api.securityTools({ projectId: c.id }),
        toolsOnly && c.view ? c.view : api.securityFindings({ projectId: c.id }),
        toolsOnly && c.view ? c.packages : packagesOf(),
      ]);
      if (cur !== c) return;
      Object.assign(c, { tools, view, packages: packages || [], error: null });
      told(c);
      if (!toolsOnly) window.PoQueue?.load(c.id); // #161: po-queue:changed draws again
    } catch (e) {
      if (cur !== c) return;
      c.error = errMsg(e);
    }
    render();
  }

  // while the tools run, their rows are read again; #169: a scan the service started (after a merged Security run)
  // too, the findings read again when it ends
  const scanning = (c) => c.busy || !!c.tools?.running;
  function poll() {
    if (cur.timer || !scanning(cur)) return;
    const c = cur;
    c.timer = setTimeout(async () => {
      c.timer = null;
      if (cur !== c || !scanning(c)) return;
      const outside = !c.busy;
      await load({ toolsOnly: true });
      if (cur === c && outside && !scanning(c)) await load();
      poll();
    }, POLL_MS);
  }

  async function run(toolIds) {
    const c = cur;
    if (c.busy) return;
    c.busy = true;
    c.update = null;
    render();
    poll();
    try {
      const out = await api.runSecurityTools({ projectId: c.id, toolIds });
      c.update = out?.update || null;
      const failed = (out?.ran || []).filter((r) => r.status === 'failed');
      if (failed.length) showToast(t('project_security.some_failed', { count: failed.length }), failed[0].error || '');
    } catch (e) {
      showToast(t('project_security.could_not_run'), errMsg(e));
    } finally {
      c.busy = false;
    }
    if (cur === c) await load();
  }

  // #196 Install of a tool Craftorio downloads itself (security:installTool); the tools are read again after it, so
  // the row turns installed or keeps the prose with the download's error
  async function installTool(toolId) {
    const c = cur;
    if (c.installing.has(toolId)) return;
    c.installing.add(toolId);
    render();
    try {
      const out = await api.installSecurityTool({ projectId: c.id, toolId });
      if (!out?.ok) showToast(t('project_security.install_failed'), out?.error || '');
    } catch (e) {
      showToast(t('project_security.install_failed'), errMsg(e));
    } finally {
      c.installing.delete(toolId);
    }
    if (cur === c) await load({ toolsOnly: true });
  }

  const rows = () => cur.tools?.tools || [];
  const staleIds = () => rows().filter((r) => !r.soon && r.applies && ['stale', 'failed'].includes(r.state)).map((r) => r.id);

  // Create issue (and prioritize) for one finding: the findings its fix closes get the same issue.
  // #158: `advisory`: a private security advisory draft on GitHub instead of an issue
  async function createIssue(findingId, prioritize, advisory = false) {
    const c = cur;
    if (c.creating) return;
    c.creating = true;
    render();
    try {
      const { filed } = await api.createSecurityIssue({ projectId: c.id, findingId, prioritize, ...(advisory ? { advisory: true } : {}) });
      if (filed.where === 'advisory') showToast(t('project_security.advisory_created'));
      else if (filed.queued) showToast(t('project_security.issue_created_queued', { issue: filed.issue })); // #161
      else showToast(t(prioritize ? 'project_security.issue_created_prioritized' : 'project_security.issue_created', { issue: filed.issue }));
    } catch (e) {
      showToast(t('project_security.could_not_create_issue'), errMsg(e));
    } finally {
      c.creating = false;
    }
    if (cur === c) await load();
  }

  // "Create issues (n)": the findings shown without an issue, one issue per shared fix, not prioritized
  async function createAll() {
    const c = cur;
    if (c.creating) return;
    const todo = V().toFile(c.view.findings, c.filter);
    if (!todo.length) return;
    c.creating = true;
    render();
    let made = 0;
    try {
      for (const f of todo) {
        await api.createSecurityIssue({ projectId: c.id, findingId: f.id, prioritize: false });
        made += 1;
      }
      showToast(t('project_security.issues_created', { count: made }));
    } catch (e) {
      showToast(t('project_security.could_not_create_issue'), errMsg(e));
    } finally {
      c.creating = false;
    }
    if (cur === c) await load();
  }

  // #170 every finding of a package, checked or not (the package made by hand: its own list)
  const packageAllIds = (c, key) => (key === V().MADE ? c.made : (c.packages.find((p) => p.id === key)?.findingIds || []));

  // #170 the findings of a package still checked
  function packageIds(c, key) {
    const off = c.unselected.get(key) || new Set();
    return packageAllIds(c, key).filter((id) => !off.has(id));
  }

  // #255 "Uncheck all" / "Check all": every finding of the package, folded or not
  function checkAll(key, on) {
    if (on) cur.unselected.delete(key);
    else cur.unselected.set(key, new Set(packageAllIds(cur, key)));
    render();
  }

  // #170 "Create issue and prioritize the package": one issue and one Security roadmap item for its checked findings
  async function createPackage(key) {
    const c = cur;
    if (c.creating) return;
    const findingIds = packageIds(c, key);
    if (!findingIds.length) return;
    const made = key === V().MADE;
    c.creating = true;
    render();
    try {
      const { filed } = await api.createSecurityPackageIssue({ projectId: c.id, packageId: made ? null : key, findingIds });
      c.unselected.delete(key);
      if (made) c.made = [];
      showToast(t('project_security.package_created', { issue: filed?.issue ?? '' }));
    } catch (e) {
      showToast(t('project_security.could_not_create_issue'), errMsg(e));
    } finally {
      c.creating = false;
    }
    if (cur === c) await load();
  }

  // #170 "Make a package": the findings selected in the list, shown as a package made by hand
  function makePackage() {
    const open = new Set((cur.view?.findings || []).filter((f) => (f.state === 'new' || f.state === 'known') && !f.filed).map((f) => f.id));
    const ids = [...cur.selected].filter((id) => open.has(id));
    if (!ids.length) return;
    cur.made = ids;
    cur.unselected.delete(V().MADE);
    cur.selected = new Set();
    render();
  }

  function toggleIn(set, id, on) {
    if (on) set.add(id); else set.delete(id);
  }

  async function saveRisk(findingId) {
    const c = cur;
    const reason = String(c.box.querySelector(`[data-psec-reason="${findingId}"]`)?.value || '').trim();
    if (!reason) { c.risk = { ...c.risk, reason, error: t('project_security.risk_needs_reason') }; render(); return; }
    try {
      c.view = await api.acceptSecurityRisk({ projectId: c.id, findingId, reason, days: c.risk.days });
      c.risk = null;
      c.open.delete(findingId);
      told(c);
    } catch (e) {
      c.risk = { ...c.risk, reason, error: errMsg(e) };
    }
    if (cur === c) render();
  }

  async function reopen(findingId) {
    const c = cur;
    try {
      c.view = await api.reopenSecurityFinding({ projectId: c.id, findingId });
      told(c);
    } catch (e) {
      showToast(t('project_security.could_not_reopen'), errMsg(e));
    }
    if (cur === c) render();
  }

  function setFilter(part) {
    cur.filter = { ...cur.filter, ...part };
    render();
  }

  function toggleMore(id) {
    if (cur.open.has(id)) cur.open.delete(id); else cur.open.add(id);
    if (cur.risk?.id === id && !cur.open.has(id)) cur.risk = null;
    render();
  }

  /** The Security tab of project `id` in `box`. */
  async function show(id, box) {
    if (cur?.id !== id) {
      if (cur?.timer) clearTimeout(cur.timer);
      cur = {
        id, box, tools: null, view: null, packages: [], error: null, busy: false, creating: false, toolsOpen: false,
        filter: { severity: 'all', state: 'open', tool: 'all' }, open: new Set(), risk: null, timer: null,
        unselected: new Map(), selected: new Set(), made: [], installing: new Set(), expanded: new Set(), file: null,
      };
    }
    cur.box = box;
    render();
    await load();
    if (cur?.id === id) poll();
  }

  // a click → its action, or null
  function clickAction(e) {
    const el = e.target;
    const pick = (attr) => el.closest(`[${attr}]`)?.getAttribute(attr);
    let v;
    if (el.closest('[data-psec-run-all]')) return () => run(null);
    if (el.closest('[data-psec-run-stale]')) return () => run(staleIds());
    if ((v = pick('data-psec-run'))) return () => run([v]);
    if ((v = pick('data-psec-download'))) return () => installTool(v);
    if (el.closest('[data-psec-tools-toggle]')) return () => { cur.toolsOpen = !cur.toolsOpen; render(); };
    if ((v = pick('data-psec-sev'))) return () => setFilter({ severity: v });
    if ((v = pick('data-psec-state'))) return () => setFilter({ state: v });
    if (el.closest('[data-psec-create-all]')) return () => createAll();
    if ((v = pick('data-psec-package-create'))) return () => createPackage(v);
    if (el.closest('[data-psec-package-make]')) return () => makePackage();
    // #255: a package's "Show n more" / "Show less" (kept across redraws), "Uncheck all" / "Check all"
    if ((v = pick('data-psec-package-more'))) return () => { toggleIn(cur.expanded, v, !cur.expanded.has(v)); render(); };
    if ((v = pick('data-psec-package-all'))) {
      const on = el.closest('[data-psec-package-all]').getAttribute('data-on') === '1';
      return () => checkAll(v, on);
    }
    if ((v = pick('data-psec-create'))) {
      const { dataset } = el.closest('[data-psec-create]');
      return () => createIssue(v, dataset.prioritize !== undefined, dataset.advisory !== undefined);
    }
    if ((v = pick('data-psec-more'))) return () => toggleMore(v);
    if ((v = pick('data-psec-risk'))) return () => { cur.risk = { id: v, reason: '', days: 90, error: null }; render(); };
    if ((v = pick('data-psec-days'))) return () => { cur.risk = { ...cur.risk, days: Number(v), error: null }; render(); };
    if (el.closest('[data-psec-risk-cancel]')) return () => { cur.risk = null; render(); };
    if ((v = pick('data-psec-risk-save'))) return () => saveRisk(v);
    if ((v = pick('data-psec-reopen'))) return () => reopen(v);
    // #256: a finding's file:line opens its file; the file view's Close
    if ((v = pick('data-psec-open'))) return () => openFile(v);
    if (el.closest('[data-psec-file-close]')) return () => { cur.file = null; render(); };
    return null;
  }

  /** A click inside the tab runs its action; true when it was one of the tab's. */
  function onClick(e) {
    const action = cur?.box?.contains(e.target) ? clickAction(e) : null;
    if (action) action();
    return !!action;
  }

  /** A change inside the tab (the tool filter, #170 a package's or a row's checkbox); true when it was the tab's. */
  function onChange(e) {
    const el = e.target;
    if (!cur?.box?.contains(el)) return false;
    let v;
    if ((v = el.getAttribute?.('data-psec-package-pick'))) {
      const key = el.getAttribute('data-psec-package');
      if (!cur.unselected.has(key)) cur.unselected.set(key, new Set());
      toggleIn(cur.unselected.get(key), v, !el.checked);
      render();
      return true;
    }
    if ((v = el.getAttribute?.('data-psec-select'))) {
      toggleIn(cur.selected, v, !!el.checked);
      render();
      return true;
    }
    if (!el.closest?.('[data-psec-tool]')) return false;
    setFilter({ tool: el.value || 'all' });
    return true;
  }

  /** The Summary card's read of project `id`: { counts, findings, ran, lastRun, staleTools }, or undefined when it fails. */
  async function summary(id) {
    try {
      const [view, tools] = await Promise.all([api.securityFindings({ projectId: id }), api.securityTools({ projectId: id })]);
      const mine = tools.tools.filter((r) => !r.soon && r.applies);
      return { ...view, tools: mine.length, staleTools: mine.filter((r) => ['stale', 'failed'].includes(r.state)).length };
    } catch {
      return undefined;
    }
  }

  // an install's terminal ended: the tools are read again (the one just installed is found now)
  if (typeof onSuggestedCommandExit === 'function') {
    onSuggestedCommandExit(({ command }) => {
      if (cur?.box && rows().some((r) => r.installCommand === command)) load({ toolsOnly: true });
    });
  }
  // #161: the Product Owner's queue was read again (or is being planned): the box follows
  if (typeof document !== 'undefined') {
    document.addEventListener('po-queue:changed', (e) => {
      const id = /** @type {CustomEvent} */ (e).detail?.projectId;
      if (cur?.box && cur.view && id === cur.id && !cur.creating) render();
    });
  }

  window.ProjectSecurity = {
    onChange,
    onClick,
    onData: (cb) => { onDataCb = cb; },
    show,
    summary,
  };
})();
