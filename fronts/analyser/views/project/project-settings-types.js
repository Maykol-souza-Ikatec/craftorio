/* global esc, t */
// @ts-check
// #291: Project Settings › Workflows, "Workflow per issue type" (project-settings.js draws it, keeps its draft and
// saves it with the page's Save): one row per issue type (DefaultWorkflow.typeRows, IssueTypes order) in
// data-testid="settings-type-table":
// - settings-type-row-<type> (hidden when the filter leaves it out): the type's chip and meaning (IssueTypes), its
//   workflow select settings-type-workflow-<type> (data-ps-type; the installed workflows that take a task, the
//   row's own and default names kept), its badge settings-type-badge-<type> (data-badge default | adjusted (this
//   project's choice) | repository (the manifest's kinds) | soon (not installed: "coming soon · uses <fallback>")),
//   its mode settings-type-mode-<type> (feat / fix: the #267 tiles row of the page, `modeOf`; docs "in the docs
//   repository", ci "always a remote PR"; a workflow with a local | remote `mode`: two tiles, data-ps-act="type-mode";
//   else one line), what proves it settings-type-proof-<type> and, on a manifest's row, the note
//   settings-type-manifest-note-<type> naming .craftorio/project.yaml;
// - the filters settings-type-filter-all | -adjusted | -missing (aria-pressed, data-ps-act="type-filter") and
//   Restore defaults settings-type-restore (data-ps-act="type-restore": the project's choices dropped, unsaved).
// The draft: { types (the project's choices { <type>: { name, inputs } }), restored, filter }.
// window.ProjectSettingsTypes = { rows, tableHtml, changes, patch, pick, setMode }. Uses app.js globals (esc, t).

(function () {
  const DW = () => window.DefaultWorkflow;
  const fileOf = (wf) => String(wf?.file || `${wf?.name || ''}.yaml`).replace(/^.*[\\/]/, '');
  const usable = (workflows) => (workflows || []).filter((w) => !w.error);
  const KIND_OF = { feat: 'feature', fix: 'fix' };
  const MODES = ['local', 'remote'];
  const MODE_ICON = (v) => window.WorkflowTiles?.ICONS?.mode?.[v] || '';

  /** The rows with the draft (the project's choices being made; Restore drops the old Feature / Fix entries too). */
  function rows(p, draft, workflows) {
    const project = { ...p, workflowTypes: draft.types, workflowKinds: draft.restored ? null : p.workflowKinds };
    return DW().typeRows(project, p.manifest, usable(workflows).map(fileOf));
  }
  const savedRows = (p, workflows) => DW().typeRows(p, p.manifest, usable(workflows).map(fileOf));

  const badgeOf = (row) => (row.source === 'project' ? 'adjusted' : row.source === 'manifest' ? 'repository' : row.installed ? 'default' : 'soon');
  const badgeText = (row, badge) => t(`project.settings_types_badge_${badge}`, { name: DW().typeFallback(row.type) });

  // the installed workflows that take a task, with the row's own and default names
  function selectHtml(row, workflows) {
    const names = usable(workflows).filter((w) => w.inputs?.task).map((w) => DW().label(fileOf(w)));
    const all = [...new Set([...names, row.name, row.defaultName])];
    const installed = new Set(names);
    const options = all.map((n) => [n, installed.has(n) ? n : `${n} · ${t('onboarding.coming_soon')}`]);
    const label = t('project.settings_types_col_workflow');
    return window.Select.markup(`id="ps-type-${row.type}" data-ps-type="${esc(row.type)}" data-testid="settings-type-workflow-${row.type}" aria-label="${esc(`${window.IssueTypes.issueTypeName(row.type)} · ${label}`)}"`, options, row.name);
  }

  function modeTiles(row, value) {
    return `<div class="ps-tiles" role="group" aria-label="${esc(t('project.settings_types_col_mode'))}">${MODES.map((v) => `<button type="button" class="ps-tile" data-ps-act="type-mode" data-type="${esc(row.type)}" data-value="${v}" aria-pressed="${v === value}"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${MODE_ICON(v)}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${esc(t(`project.settings_types_mode_${v}`))}</button>`).join('')}</div>`;
  }

  function modeHtml(row, draft, workflows, modeOf) {
    const line = (key, params) => `<span class="muted small">${esc(t(key, params))}</span>`;
    if (row.type === 'docs') return line('project.settings_types_mode_docs');
    if (row.type === 'ci') return line('project.settings_types_mode_ci');
    if (KIND_OF[row.type]) return modeOf(KIND_OF[row.type]);
    if (!row.installed) return line('project.settings_types_mode_fallback', { name: DW().typeFallback(row.type) });
    const def = usable(workflows).find((w) => fileOf(w) === row.runs)?.inputs?.mode;
    if (!MODES.every((m) => def?.enum?.includes(m))) return line('project.settings_types_mode_fixed');
    return modeTiles(row, draft.types?.[row.type]?.inputs?.mode || row.inputs.mode || def.default || 'local');
  }

  const shownBy = (filter, row) => (filter === 'adjusted' ? row.source === 'project' : filter === 'missing' ? !row.installed : true);

  function rowHtml(row, draft, workflows, modeOf) {
    const badge = badgeOf(row);
    const name = window.IssueTypes.issueTypeName(row.type);
    const note = row.source === 'manifest'
      ? `<p class="muted small ps-type-note" data-testid="settings-type-manifest-note-${row.type}">${esc(t('project.settings_types_manifest_note'))}</p>` : '';
    return `<div class="ps-type-row" role="row" data-testid="settings-type-row-${row.type}" data-type="${row.type}"${shownBy(draft.filter, row) ? '' : ' hidden'}>
        <div class="ps-type-cell ps-type-what" role="cell"><span class="badge ps-type-chip mono" title="${esc(name)}">${esc(row.type)}</span><span class="muted small text-cut" title="${esc(window.IssueTypes.issueTypeMeaning(row.type))}">${esc(window.IssueTypes.issueTypeMeaning(row.type))}</span></div>
        <div class="ps-type-cell ps-type-workflow" role="cell">${selectHtml(row, workflows)}
          <span class="badge ps-type-badge" data-badge="${badge}" data-testid="settings-type-badge-${row.type}">${esc(badgeText(row, badge))}</span>${note}</div>
        <div class="ps-type-cell ps-type-mode" role="cell" data-testid="settings-type-mode-${row.type}">${modeHtml(row, draft, workflows, modeOf)}</div>
        <div class="ps-type-cell muted small" role="cell" data-testid="settings-type-proof-${row.type}">${esc(t(`project.settings_type_proof_${row.type}`))}</div>
      </div>`;
  }

  /** The table: the filters and Restore defaults over the rows, the breaking change's note under them. `modeOf(kind)`: the page's Feature / Fix tiles row. */
  function tableHtml({ p, draft, workflows, modeOf }) {
    const filter = (id) => `<button type="button" class="ps-type-filter" data-ps-act="type-filter" data-filter="${id}" data-testid="settings-type-filter-${id}" aria-pressed="${(draft.filter || 'all') === id}">${esc(t(`project.settings_types_filter_${id}`))}</button>`;
    const head = ['type', 'workflow', 'mode', 'proof'].map((c) => `<div class="ps-type-cell" role="columnheader">${esc(t(`project.settings_types_col_${c}`))}</div>`).join('');
    return `<div class="ps-block ps-types">
        <div class="ps-types-bar"><h4 class="ps-group-head">${esc(t('project.settings_types_title'))}</h4>
          <div class="ps-type-filters" role="group" aria-label="${esc(t('project.settings_types_filters'))}">${['all', 'adjusted', 'missing'].map(filter).join('')}</div>
          <button type="button" class="btn sm ghost" data-ps-act="type-restore" data-testid="settings-type-restore">${esc(t('project.settings_types_restore'))}</button></div>
        <div class="ps-type-table" role="table" aria-label="${esc(t('project.settings_types_title'))}" data-testid="settings-type-table">
          <div class="ps-type-row ps-type-head" role="row">${head}</div>
          ${rows(p, draft, workflows).map((row) => rowHtml(row, draft, workflows, modeOf)).join('')}
        </div>
        <p class="muted small">${esc(t('project.settings_types_breaking'))}</p>
      </div>`;
  }

  /** The save bar's items: a type whose workflow (or its source) changed; Restore with nothing to drop is no change. */
  function changes(p, draft, workflows) {
    const before = savedRows(p, workflows);
    return rows(p, draft, workflows).map((r, i) => [before[i], r])
      .filter(([was, now]) => now.name !== was.name || now.source !== was.source || JSON.stringify(now.inputs) !== JSON.stringify(was.inputs))
      .map(([was, now]) => ({ kind: null, text: `${now.type} · ${was.name} → ${now.name}` }));
  }

  /** The patch of the types (nothing when unchanged): workflowTypes, and the Feature / Fix entries the engine reads (workflowForKind) for feat / fix. */
  function patch(p, draft, workflows) {
    if (!changes(p, draft, workflows).length && !draft.restored) return {};
    const types = JSON.parse(JSON.stringify(draft.types || {}));
    const old = draft.restored ? {} : { ...(p.workflowKinds || {}) };
    const kinds = { ...old };
    for (const [type, kind] of Object.entries(KIND_OF)) {
      if (types[type]) kinds[kind] = { ...old[kind], name: types[type].name, inputs: { ...old[kind]?.inputs, ...types[type].inputs } };
    }
    const changedKinds = draft.restored || Object.keys(KIND_OF).some((type) => types[type]);
    return { workflowTypes: types, ...(changedKinds ? { workflowKinds: Object.keys(kinds).length ? kinds : null } : {}) };
  }

  /** A workflow picked for a type: the project's choice; the default picked back (nothing else naming it) drops it. */
  function pick(p, draft, workflows, type, name) {
    const types = { ...(draft.types || {}) };
    delete types[type];
    const without = rows(p, { ...draft, types }, workflows).find((r) => r.type === type);
    if (!(without?.source === 'default' && without.name === name)) types[type] = { name, inputs: {} };
    return types;
  }

  /** A type's mode tile picked: the row's workflow with that mode, as the project's choice. */
  function setMode(p, draft, workflows, type, mode) {
    const row = rows(p, draft, workflows).find((r) => r.type === type);
    if (!row) return { ...(draft.types || {}) };
    return { ...(draft.types || {}), [type]: { name: row.name, inputs: { ...row.inputs, mode } } };
  }

  window.ProjectSettingsTypes = {
    changes,
    patch,
    pick,
    rows,
    setMode,
    tableHtml,
  };
})();
