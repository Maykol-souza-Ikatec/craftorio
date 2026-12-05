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
// A choice not installed yet adds "coming soon · uses <what the engine runs>" to its badge's text. Save writes each
// type's choice as its kind's workflowKinds entry (DefaultWorkflow.kindOfType, what the engine's kindWorkflow reads),
// feat / fix through DefaultWorkflow.kindsPatch (shared with the Overview's selects and the wizard's Finish; only the
// entries given or already set are kept); the mode tiles are WorkflowTiles.tiles (settings-type-mode-tile).
// The draft: { types (the choices being made { <type>: { name, inputs } }, over the record's workflowKinds), restored, filter }.
// window.ProjectSettingsTypes = { rows, tableHtml, changes, patch, pick, setMode }. Uses app.js globals (esc, t).

(function () {
  const DW = () => window.DefaultWorkflow;
  const usable = (workflows) => (workflows || []).filter((w) => !w.error);
  const MODES = ['local', 'remote'];
  const MODE_ICON = (v) => window.WorkflowTiles?.ICONS?.mode?.[v] || '';

  // the draft's choices by type as the project's entries by kind ({ <kindOfType(type)>: { name, inputs } })
  const kindsOf = (types) => Object.fromEntries(Object.entries(types || {}).map(([type, e]) => [DW().kindOfType(type), e]));
  /** The rows with the draft (the project's choices being made over its workflowKinds; Restore drops them and the default too). */
  function rows(p, draft, workflows) {
    const restored = draft.restored ? { workflowKinds: null, defaultWorkflow: null } : {};
    const base = { ...p, ...restored };
    const workflowKinds = { ...(base.workflowKinds || {}), ...kindsOf(draft.types) };
    // a type's own default picked back drops its entry already (what Save does): the row reads "default" before Save
    Object.entries(draft.types || {}).filter(([type, e]) => !DW().typeKind(type) && isTypeDefault(base, workflows, type, e)).forEach(([type]) => {
      const kind = DW().kindOfType(type);
      if (kind) delete workflowKinds[kind];
    });
    return DW().typeRows({ ...base, workflowKinds }, p.manifest, DW().workflowFiles(workflows));
  }
  const savedRows = (p, workflows) => DW().typeRows(p, p.manifest, DW().workflowFiles(workflows));

  const badgeOf = (row) => (row.source === 'project' ? 'adjusted' : row.source === 'manifest' ? 'repository' : row.installed ? 'default' : 'soon');
  // a choice not installed yet still says the workflow the engine runs instead (kindWorkflow's fallback)
  const badgeText = (row, badge) => {
    const soon = t('project.settings_types_badge_soon', { name: row.runsName });
    return badge === 'soon' ? soon : `${t(`project.settings_types_badge_${badge}`)}${row.installed ? '' : ` · ${soon}`}`;
  };

  // the installed workflows that take a task, with the row's own and default names (DefaultWorkflow.typeChoices)
  function selectHtml(row, workflows) {
    const options = DW().typeChoices(row, workflows).map((c) => [c.name, c.installed ? c.name : `${c.name} · ${t('onboarding.coming_soon')}`]);
    const label = t('project.settings_types_col_workflow');
    return window.Select.markup(`id="ps-type-${row.type}" data-ps-type="${esc(row.type)}" data-testid="settings-type-workflow-${row.type}" aria-label="${esc(`${window.IssueTypes.issueTypeName(row.type)} · ${label}`)}"`, options, row.name);
  }

  // the #267 tiles (WorkflowTiles.tiles, the page's markup) of a type's local / remote mode
  function modeTiles(row, value) {
    return window.WorkflowTiles.tiles({
      kind: 'mode', value, label: t('project.settings_types_col_mode'), act: `data-ps-act="type-mode" data-type="${esc(row.type)}"`,
      testid: 'settings-type-mode-tile', choices: MODES.map((v) => ({ value: v, label: t(`project.settings_types_mode_${v}`) })),
    });
  }

  function modeHtml(row, draft, workflows, modeOf) {
    const line = (key, params) => `<span class="muted small">${esc(t(key, params))}</span>`;
    if (row.type === 'docs') return line('project.settings_types_mode_docs');
    if (row.type === 'ci') return line('project.settings_types_mode_ci');
    if (DW().typeKind(row.type)) return modeOf(DW().typeKind(row.type));
    if (!row.installed) return line('project.settings_types_mode_fallback', { name: row.runsName });
    const def = usable(workflows).find((w) => DW().workflowFiles([w])[0] === row.runs)?.inputs?.mode;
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

  // a row's change in the save bar's words: the workflow, else (the same workflow) its mode, else its source
  function changeText(was, now) {
    if (now.name !== was.name) return `${now.type} · ${was.name} → ${now.name}`;
    const mode = now.inputs.mode;
    if (mode && mode !== was.inputs.mode) return `${now.type} · ${now.name} · ${t('project.settings_types_col_mode')}: ${t(`project.settings_types_mode_${mode}`)}`;
    return `${now.type} · ${now.name} · ${t(`project.settings_types_badge_${badgeOf(now)}`, { name: now.runsName })}`;
  }

  /** The save bar's items: a type whose workflow (or its mode, its source) changed; Restore with nothing to drop is no change. */
  function changes(p, draft, workflows) {
    const before = savedRows(p, workflows);
    return rows(p, draft, workflows).map((r, i) => [before[i], r])
      .filter(([was, now]) => now.name !== was.name || now.source !== was.source || JSON.stringify(now.inputs) !== JSON.stringify(was.inputs))
      .map(([was, now]) => ({ kind: null, text: changeText(was, now) }));
  }

  /** The patch of the types (nothing when unchanged): each type's choice as its kind's workflowKinds entry, the one the engine reads; feat / fix through DefaultWorkflow.kindsPatch (the Overview's and the wizard's write); Restore drops the entries and the default. */
  function patch(p, draft, workflows) {
    if (!changes(p, draft, workflows).length && !draft.restored) return {};
    const types = Object.entries(JSON.parse(JSON.stringify(draft.types || {})));
    const given = kindsOf(Object.fromEntries(types.filter(([type]) => DW().typeKind(type))));
    const others = kindsOf(Object.fromEntries(types.filter(([type]) => !DW().typeKind(type))));
    const restored = draft.restored ? { workflowKinds: null, defaultWorkflow: null } : {};
    const base = { ...p, ...restored };
    const out = Object.keys(given).length ? { ...restored, ...ownKinds(base, given, DW().kindsPatch(base, p.manifest, given)) } : { ...restored };
    if (!Object.keys(others).length) return out;
    const kinds = { ...(out.workflowKinds || base.workflowKinds || {}), ...others };
    types.filter(([type, e]) => !DW().typeKind(type) && isTypeDefault(base, workflows, type, e)).forEach(([type]) => {
      const kind = DW().kindOfType(type);
      if (kind) delete kinds[kind];
    });
    return { ...out, workflowKinds: kinds };
  }
  // a type's choice that is what the type runs without an entry (its default, no inputs): no entry to keep (the wizard drops it too)
  function isTypeDefault(base, workflows, type, e) {
    if (Object.keys(e?.inputs || {}).length) return false;
    const workflowKinds = { ...(base.workflowKinds || {}) };
    const kind = DW().kindOfType(type);
    if (kind) delete workflowKinds[kind];
    const row = DW().typeRows({ ...base, workflowKinds }, base.manifest, DW().workflowFiles(workflows)).find((r) => r.type === type);
    return row?.source === 'default' && row.name === e.name;
  }
  // the entries given or the project already had: an entry the owner did not touch stays resolved (its badge default)
  function ownKinds(base, given, kinds) {
    const keep = (kind) => Object.hasOwn(given, kind) || !!base.workflowKinds?.[kind]?.name;
    return { ...kinds, workflowKinds: Object.fromEntries(Object.entries(kinds.workflowKinds).filter(([kind]) => keep(kind))) };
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
