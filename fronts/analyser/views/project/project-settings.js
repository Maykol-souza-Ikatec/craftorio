/* global api, $, esc, t, state, errMsg, showToast, runAppCommandHtml */
// #741: the one place to edit a project, on its page's Settings tab (project.js, #project-settings-box).
// #267: a page of five sections (data-testid="project-settings"), listed on the left (project-settings-menu, items
// project-settings-nav-<id> with their summary project-settings-summary-<id>, the open one aria-current="page"; pills
// on top at a narrow width, project-settings.css) beside the open section (project-settings-content,
// project-settings-section-<id>), every section drawn, the others hidden:
// - Workflows: a row per kind (settings-workflow-row-<kind>: feature, fix, release, ci) with the new-project wizard's
//   tiles (WorkflowTiles, packages/ui-kit/workflow-tiles.js, over OnboardingModel.variantChoicesOf: settings-workflow-tile,
//   aria-pressed); a tile is a shortcut that fills workflow parameters
//   (settings-workflow-fills-<kind> says which: mode and test order, the CI parameter; release keeps its cadence in
//   the project's workflow picks); how the work is documented (#633) and the project's workflows (#486,
//   project-workflows.js, its #project-workflows box moved in);
// - Workflow parameters: one tab per kind (params-kind-<kind>), the inputs its workflow marks `project: true`, read
//   from the YAML (api.listWorkflows), grouped by `group` (data-param-group), enums as tiles
//   (param-tile-<input>-<value>), `show_if` held over the values being chosen (WorkflowInputs.evalCondition); each
//   value's origin (param-origin-<input>, data-origin workflow | repository | detected | project: RunInputs.
//   resolveProjectInputs over the repository's kinds, the detected run defaults and this project's
//   `workflowInputs` and run defaults) and, on this project's own value, "Reset to default" (param-reset-<input>);
//   typing in a text parameter redraws around its box, never the box itself (the focus stays);
// - Documents (#259: data-testid="project-docs", this repository or another project's, its folder project-docs-folder);
// - General: name, description, repository, folder (… picks one, api.pickFolder), base branch (the run default
//   base_branch, #735), what a roadmap does when its local base is behind origin (#805, base_behind);
// - Advanced: Local preview (install / command / URL, the command detected in the folder, #115:
//   api.suggestLocalPreview, "Use it"), the rule checks (#50: project-checks-on, project-checks, the run default
//   check_command, `off` when unchecked; project-check-commands lists what the folder gives), "Install without
//   scripts" (#472), "Prefer the repository's workflows" (#554) and "Delete the branch after the merge".
// One save bar (project-settings-savebar, hidden without changes) lists each unsaved change (savebar-change):
// Discard (project-settings-discard) puts every value back, Save (project-settings-save) sends api.updateProject once
// (the name and the folder are required) with this project's workflow parameters of every kind; nothing saves while
// clicking or typing. The page redraws on run events: drawn again only when the project's saved fields changed,
// never while it has unsaved changes. window.ProjectSettings.show(project, box, { open }). Uses app.js globals.

(function () {
  // { id, dirty (a field of the form), detected (the suggestion "Use it" took), sig, section, kind, saved / draft
  // (workflowInputs), picks (a row's pick that fills nothing: the fix's tests, the release cadence) }
  let cur = null;
  let loaded = null; // { id, workflows, hints }: read once per project, kept across redraws
  const SECTIONS = ['workflows', 'params', 'documents', 'general', 'advanced'];
  const KINDS = () => window.DefaultWorkflow.SETTINGS_KINDS;
  // the sections' icons (24px strokes, the frozen mockup's line icons)
  const SECTION_ICON = {
    workflows: 'M6 3v12M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9a9 9 0 0 1-9 9',
    params: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4M16 4v4M8 10v4M14 16v4',
    documents: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
    general: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M4.9 19.1l2.2-2.2M16.9 7.1l2.2-2.2',
    advanced: 'M4 17l6-5-6-5M12 19h8',
  };
  const svg = (d, size = 16, box = 24) => `<svg aria-hidden="true" viewBox="0 0 ${box} ${box}" width="${size}" height="${size}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const clone = (v) => JSON.parse(JSON.stringify(v || {}));
  const same = (a, b) => String(a ?? '') === String(b ?? '');

  const field = (id, label, value, opts = {}) => `<div class="field">
      <label for="${id}">${esc(label)}${opts.optional ? ` <span class="muted">${esc(t('projects.optional'))}</span>` : ''}</label>
      ${opts.row ? `<div class="row"><input type="text" id="${id}" value="${esc(value || '')}" />${opts.row}</div>` : `<input type="text" id="${id}" value="${esc(value || '')}"${opts.placeholder ? ` placeholder="${esc(opts.placeholder)}"` : ''} />`}
      ${opts.hint ? `<div class="hint">${esc(opts.hint)}</div>` : ''}
    </div>`;

  const check = (id, testid, label, hint, on) => `<div class="field">
      <label class="check small"><input type="checkbox" id="${id}" data-testid="${testid}"${on ? ' checked' : ''} /><span>${esc(label)}</span></label>
      <div class="hint">${esc(hint)}</div>
    </div>`;

  // #805: a fixed list, a short control
  const baseBehind = (saved) => `<div class="field">
      <label for="ps-base-behind">${esc(t('project.settings_base_behind'))}</label>
      ${window.Select.markup('id="ps-base-behind" data-testid="project-base-behind"', ['', 'continue', 'update'].map((value) => [value, t(`project.settings_base_behind_${value || 'ask'}`)]), saved || '')}
      <div class="hint">${esc(t('project.settings_base_behind_hint'))}</div>
    </div>`;

  // #259 where the project's SDLC documents live: this repository (docs/work) or another project's repository
  // (a documents repository such as craftorio-docs) with its folder; the app commits there and never pushes
  function documents(p) {
    const others = (state.projects || []).filter((x) => x.id !== p.id && x.folder);
    const repo = p.docs?.mode === 'repo' ? p.docs.project : '';
    const options = [['', t('project.settings_docs_here')], ...others.map((x) => [x.id, x.name || x.id])];
    return `<div class="field">
        <label for="ps-docs">${esc(t('project.settings_docs'))}</label>
        ${window.Select.markup('id="ps-docs" data-testid="project-docs"', options, repo)}
        <div class="hint">${esc(t('project.settings_docs_hint'))}</div>
      </div>
      <div class="field">
        <label for="ps-docs-folder">${esc(t('project.settings_docs_folder'))}</label>
        <input type="text" id="ps-docs-folder" data-testid="project-docs-folder" value="${esc(p.docs?.folder || '')}" placeholder="${esc(t('project.settings_docs_folder_placeholder'))}" />
        <div class="hint">${esc(t('project.settings_docs_folder_hint'))}</div>
      </div>`;
  }

  // the docs setting the form asks for: null is this repository's docs/work
  function docsOf(val) {
    const project = val('#ps-docs');
    const folder = val('#ps-docs-folder');
    if (project) return { mode: 'repo', project, folder: folder || 'docs/work' };
    return folder && folder !== 'docs/work' ? { mode: 'project', folder } : null;
  }

  const checksAreOff = (p) => window.WorkflowInputs.checksOf(p.runDefaults?.check_command).off;

  // #50: off, the box is not used
  function checks(p) {
    const off = checksAreOff(p);
    return `${check('ps-checks-on', 'project-checks-on', t('project.settings_checks_on'), t('project.settings_checks_on_hint'), !off)}
      <div class="field">
        <label for="ps-checks">${esc(t('project.settings_checks'))}</label>
        <input type="text" id="ps-checks" data-testid="project-checks" value="${esc(off ? '' : p.runDefaults?.check_command || '')}"${off ? ' disabled' : ''} />
        <div class="hint">${esc(t('project.settings_checks_hint'))}</div>
        <div id="ps-checks-found" class="hint" data-testid="project-check-commands">${esc(t('project.settings_checks_looking'))}</div>
      </div>`;
  }

  // #50: what the folder gives (the saved analysis' command, else the script or the tools found in it)
  function showChecks(p, hints) {
    const box = $('#ps-checks-found');
    if (!box || cur?.id !== p.id) return;
    const defaults = hints?.runDefaults;
    if (!defaults) { box.textContent = t('project.settings_checks_unread'); return; }
    const given = p.runDefaults?.check_command ? '' : defaults.check_command;
    box.innerHTML = `${esc(t('project.settings_checks_found'))} ${window.WorkflowInputs.checksHtml(window.WorkflowInputs.checksOf(given, defaults))}`;
  }

  // the run default check_command the form asks for: off, the owner's commands, or null (what is found)
  function checkCommandOf(val) {
    return $('#ps-checks-on')?.checked === false ? 'off' : val('#ps-checks') || null;
  }

  // ---- #267: the workflow parameters of each kind ------------------------------------------------------------

  const kindLabel = (kind) => t(`project.settings_kind_${kind}`);
  const fileOf = (wf) => String(wf?.file || `${wf?.name || ''}.yaml`).replace(/^.*[\\/]/, '');
  // the kind's workflow entry (its name from the project, the manifest, the picks; release by its name; an old name
  // through its alias: DefaultWorkflow.installedFile), or null
  function workflowOf(p, kind) {
    const name = window.DefaultWorkflow.kindWorkflowName(p, p.manifest, kind);
    if (!name || !loaded?.workflows) return null;
    const usable = loaded.workflows.filter((w) => !w.error);
    const file = window.DefaultWorkflow.installedFile(name, usable.map(fileOf));
    return (file && usable.find((w) => fileOf(w) === file)) || null;
  }
  const projectInputs = (wf) => Object.entries(wf?.inputs || {}).filter(([, def]) => def?.project === true);
  const labelOf = (key, def) => window.WorkflowInputs.label(key, def || {});
  const hasOwn = (kind, key) => Object.hasOwn(cur.draft[kind] || {}, key);

  // the values of a kind and their origins, with this project's draft (mine) or without it (the reset's value);
  // a detected value that is the workflow's own default says "workflow"
  function resolved(p, kind, mine = true) {
    const wf = workflowOf(p, kind);
    if (!wf) return { values: {}, origins: {} };
    const out = window.RunInputs.resolveProjectInputs({
      workflow: wf, kind, repository: p.manifest?.kinds || {}, detected: loaded?.hints?.runDefaults || {},
      project: mine ? { workflowInputs: cur.draft, runDefaults: p.runDefaults } : { runDefaults: p.runDefaults },
    });
    for (const [k, origin] of Object.entries(out.origins)) {
      if (origin === 'detected' && same(out.values[k], wf.inputs[k].default)) out.origins[k] = 'workflow';
    }
    return out;
  }

  const optionText = (def, v) => (Array.isArray(def?.enum) || def?.options ? window.WorkflowInputs.optionLabel(def, v) : String(v ?? ''));

  function setDraft(kind, key, value) {
    cur.draft = { ...cur.draft, [kind]: { ...(cur.draft[kind] || {}), [key]: value } };
  }
  function resetDraft(kind, key) {
    const own = { ...(cur.draft[kind] || {}) };
    delete own[key];
    cur.draft = { ...cur.draft, [kind]: own };
    if (!Object.keys(own).length) delete cur.draft[kind];
  }

  // a value's origin badge, the workflow's default and, on this project's own value, "Reset to default"
  function originLine(kind, wf, key, def, origin) {
    const fallback = def.default === undefined || def.default === '' ? '' : `<span class="muted small">${esc(t('project.settings_origin_default', { file: fileOf(wf), value: optionText(def, def.default) }))}</span>`;
    const reset = hasOwn(kind, key)
      ? `<button type="button" class="btn sm ghost" data-ps-act="reset" data-kind="${esc(kind)}" data-key="${esc(key)}" data-testid="param-reset-${esc(key)}">${esc(t('project.settings_reset'))}</button>` : '';
    return `<span class="badge ps-origin" data-origin="${origin}" data-testid="param-origin-${esc(key)}">${esc(t(`project.settings_origin_${origin}`))}</span>${fallback}${reset}`;
  }

  // the parameters' icons (16px strokes, the tiles' style): by key, then by group; the mode's tiles take their own
  const PARAM_ICONS = {
    mode: 'M2.5 3.5h11v7h-11zM1 13h14',
    push_after_merge: 'M8 11V3M5 6l3-3 3 3M3 13h10',
    ci: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M5.8 8.2l1.6 1.6 3-3.2',
    validation: 'M8 2 3 4v4c0 3 2.2 5 5 6 2.8-1 5-3 5-6V4zM5.8 8l1.6 1.6 3-3.1',
    review: 'M6 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4M2.5 13c0-2 1.6-3.5 3.5-3.5S9.5 11 9.5 13M11 7a1.6 1.6 0 1 0 0-3.2M11.5 9.6c1.3.3 2.2 1.6 2.2 3.4',
    retrospective: 'M3 8a5 5 0 1 0 1.5-3.5M3 2.5v2.5h2.5',
    approve_before_merge: 'M2.5 8.5 6 12l7.5-8',
    git_platform: 'M5 4.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5 11.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M3.5 6v4M14 11.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M12.5 10V6.5A2 2 0 0 0 10.5 4.5H8',
    developer_model: 'M4 4h8v8H4zM6 1.5V4M10 1.5V4M6 12v2.5M10 12v2.5M1.5 6H4M1.5 10H4M12 6h2.5M12 10h2.5',
    developer_effort: 'M2 13h12M4 13V9M8 13V5M12 13V2.5',
    screenshots: 'M2 4.5h3l1-1.5h4l1 1.5h3v8H2zM8 11a2.2 2.2 0 1 0 0-4.4A2.2 2.2 0 0 0 8 11',
    ui_folders: 'M2 4h4l1.5 1.5H14V12H2z',
    steps_folders: 'M2 4h4l1.5 1.5H14V12H2z',
    check_command: 'M2.5 3.5h11v9h-11zM4.5 6.5 6 8l-1.5 1.5M8 9.5h3',
    secret_scan: 'M5 7V5a3 3 0 0 1 6 0v2M3.5 7h9v6.5h-9zM8 9.5v1.5',
    build_command: 'M9.5 2.5 13.5 6.5 6.5 13.5H2.5V9.5z',
    release_ci: 'M2.5 2.5h5l6 6-5 5-6-6zM5.3 5.3h.01',
  };
  const GROUP_ICONS = {
    'How it runs': 'M8 2v2M8 12v2M2 8h2M12 8h2M3.8 3.8l1.4 1.4M10.8 10.8l1.4 1.4M3.8 12.2l1.4-1.4M10.8 5.2l1.4-1.4M8 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
    Tests: 'M2 3.5h12v9H2zM2 6h12M5.8 9.3l1.4 1.4 3-3.1',
    Checks: 'M8 2 3 4v4c0 3 2.2 5 5 6 2.8-1 5-3 5-6V4zM5.8 8l1.6 1.6 3-3.1',
    Developer: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5',
    Release: 'M2.5 2.5h5l6 6-5 5-6-6zM5.3 5.3h.01',
  };
  const icon16 = (d) => (d ? `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>` : '');
  const paramIcon = (key, def) => PARAM_ICONS[key] || (/test|e2e|suite|lane|exploratory/.test(key) ? GROUP_ICONS.Tests : GROUP_ICONS[def.group] || GROUP_ICONS['How it runs']);
  // a group's name in the interface language (the YAML's English one when there is no key for it)
  const groupLabel = (g) => {
    const key = `project.settings_group_${String(g).toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    const text = t(key);
    return text && text !== key ? text : g;
  };
  // a description's first sentence, the rest behind "more" (owner: short texts, details on demand)
  function helpHtml(text) {
    const full = String(text || '').trim();
    if (!full) return '';
    const m = /^(.{20,160}?[.:;!?])\s+(.+)$/s.exec(full);
    if (!m) return `<p class="muted small ps-param-help">${esc(full)}</p>`;
    return `<details class="ps-param-help"><summary class="muted small">${esc(m[1])} <span class="ps-more">${esc(t('project.settings_more'))}</span></summary><p class="muted small">${esc(m[2])}</p></details>`;
  }

  const shownWith = (def, values) => !def.show_if || window.WorkflowInputs.evalCondition(def.show_if, values);

  function paramHtml(p, kind, wf, key, def, { values, origins }) {
    const value = values[key];
    const origin = origins[key] || 'workflow';
    const shown = shownWith(def, values);
    const label = labelOf(key, def);
    const choices = Array.isArray(def.enum) ? def.enum : def.type === 'boolean' ? [true, false] : null;
    const control = choices && !def.multiple
      ? `<div class="ps-tiles" role="group" aria-label="${esc(label)}">${choices.map((v) => `<button type="button" class="ps-tile" data-ps-act="param" data-kind="${esc(kind)}" data-key="${esc(key)}" data-value="${esc(v)}" data-testid="param-tile-${esc(key)}-${esc(v)}" aria-pressed="${same(v, value)}">${key === 'mode' ? icon16(window.WorkflowTiles?.ICONS?.mode?.[v]) : ''}${esc(def.type === 'boolean' && !def.options ? t(v ? 'project.settings_yes' : 'project.settings_no') : optionText(def, v))}</button>`).join('')}</div>`
      : `<input type="text" id="ps-param-${esc(kind)}-${esc(key)}" data-ps-input="${esc(key)}" data-kind="${esc(kind)}" aria-label="${esc(label)}" value="${esc(Array.isArray(value) ? value.join(', ') : value ?? '')}" />`;
    return `<div class="ps-param" data-testid="workflow-param-${esc(key)}" data-key="${esc(key)}"${shown ? '' : ' hidden'}>
        <div class="ps-param-name"><span class="ps-param-icon">${icon16(paramIcon(key, def))}</span><b>${esc(label)}</b></div>
        <div class="ps-param-val">${control}
          <div class="ps-origin-line">${originLine(kind, wf, key, def, origin)}</div>
        </div>
        <div class="ps-param-desc">${helpHtml(def.description)}</div>
      </div>`;
  }

  // after typing in a text parameter: its box stays (the focus, the cursor); the tabs' dots, each parameter's origin
  // line and show_if follow the draft
  function refreshParamsInPlace(p) {
    const kind = cur.kind;
    const wf = workflowOf(p, kind);
    const tabs = $('#ps-params .ps-kind-tabs');
    if (!wf || !tabs) return;
    tabs.innerHTML = kindTabs(p);
    const { values, origins } = resolved(p, kind);
    for (const [key, def] of projectInputs(wf)) {
      const row = $(`#ps-params [data-testid="workflow-param-${key}"]`);
      if (!row) continue;
      row.hidden = !shownWith(def, values);
      const line = row.querySelector('.ps-origin-line');
      if (line) line.innerHTML = originLine(kind, wf, key, def, origins[key] || 'workflow');
    }
  }

  function paramsBody(p) {
    const kind = cur.kind;
    if (!loaded?.workflows) return `<p class="muted small">${esc(t('project.settings_params_loading'))}</p>`;
    if (kind === 'ci') return `<p class="muted small ps-empty">${esc(t('project.settings_params_ci'))}</p>`;
    const wf = workflowOf(p, kind);
    if (!wf) return `<p class="muted small ps-empty">${esc(t('project.settings_params_missing'))}</p>`;
    const inputs = projectInputs(wf);
    if (!inputs.length) return `<p class="muted small ps-empty">${esc(t('project.settings_params_none', { file: fileOf(wf) }))}</p>`;
    const res = resolved(p, kind);
    const groups = [...new Set(inputs.map(([, def]) => def.group || ''))];
    return groups.map((g) => `<div class="ps-group" data-param-group="${esc(g)}">${g ? `<h4 class="ps-group-head">${icon16(GROUP_ICONS[g])}${esc(groupLabel(g))}</h4>` : ''}
        ${inputs.filter(([, def]) => (def.group || '') === g).map(([key, def]) => paramHtml(p, kind, wf, key, def, res)).join('')}</div>`).join('');
  }

  const kindTabs = (p) => KINDS().map((kind) => {
    const wf = workflowOf(p, kind);
    return `<button type="button" class="ps-kind-tab${cur.kind === kind ? ' active' : ''}" role="tab" aria-selected="${cur.kind === kind}" aria-label="${esc(kindLabel(kind))}" data-ps-act="kind" data-kind="${kind}" data-testid="params-kind-${kind}"${wf ? ` title="${esc(fileOf(wf))}"` : ''}>${esc(kindLabel(kind))}${wf ? ` <span class="mono muted">${esc(fileOf(wf))}</span>` : ''}${changedKinds().includes(kind) ? '<span class="ps-dot" aria-hidden="true"></span>' : ''}</button>`;
  }).join('');

  function paramsSection(p) {
    return `<ol class="ps-chain" aria-label="${esc(t('project.settings_chain'))}">${['workflow', 'repository', 'project', 'run'].map((o) => `<li>${esc(t(`project.settings_chain_${o}`))}</li>`).join('')}</ol>
      <div class="ps-kind-tabs" role="tablist" aria-label="${esc(t('project.settings_param_kinds'))}">${kindTabs(p)}</div>
      <div class="ps-params" role="tabpanel">${paramsBody(p)}</div>`;
  }

  // ---- #267: the Workflows rows: the wizard's tiles, a shortcut to the parameters ------------------------------

  const M = () => window.OnboardingModel;
  const valueOf = (p, kind, key) => resolved(p, kind).values[key];
  const savedPick = (p, kind) => {
    const name = kind === 'ci' ? null : window.DefaultWorkflow.kindWorkflowName(p, p.manifest, kind);
    return (p.workflows || []).find((w) => w?.name === name)?.variant || null;
  };
  // the row's choices (fork variants only for a fork) and the picked one, from the values being chosen
  // #844 (the wizard's rule): a project with no test command known has the fix's no-tests labels
  const noTests = (p) => !!loaded?.hints && !p.runDefaults?.test_command && !loaded.hints.runDefaults?.test_command;
  function rowOf(p, kind) {
    const C = M().CHOICES;
    const entries = (choices) => Object.entries(choices).map(([value, label]) => ({ value, label }));
    if (kind === 'release') return { choices: entries(C.release), value: cur.picks.release || savedPick(p, 'release') || 'milestone' };
    if (kind === 'ci') return { choices: entries(C.ci), value: valueOf(p, 'feature', 'ci') || valueOf(p, 'fix', 'ci') || null };
    const mode = valueOf(p, kind, 'mode') || window.DefaultWorkflow.kindEntry(p, p.manifest, kind).inputs.mode || 'local';
    const order = kind === 'feature' ? valueOf(p, 'feature', 'test_order') : null;
    const tests = order ? (order === 'code_first' ? 'code' : 'e2e') : String(cur.picks[kind] || savedPick(p, kind) || 'e2e').replace(/^.*-/, '');
    const choices = M().variantChoicesOf(kind === 'fix' && noTests(p) ? 'fix_notests' : kind, p.fork?.url ? 'fork' : mode);
    return { choices, value: `${mode}-${tests}` };
  }
  // what a pick fills: [kind, key, value] of the parameters it sets
  function fillsOf(p, kind, value) {
    const has = (k, key) => !!workflowOf(p, k)?.inputs?.[key];
    if (kind === 'ci') return ['feature', 'fix'].filter((k) => has(k, 'ci')).map((k) => [k, 'ci', value]);
    if (kind === 'release') return [];
    const out = [];
    const mode = window.DefaultWorkflow.modeOfVariant(value);
    if (mode && has(kind, 'mode')) out.push([kind, 'mode', mode]);
    const order = window.DefaultWorkflow.variantTestOrder(value);
    if (order && has(kind, 'test_order')) out.push([kind, 'test_order', order]);
    return out;
  }
  function fillsText(p, kind, value) {
    const wf = workflowOf(p, kind === 'ci' ? 'feature' : kind);
    const items = fillsOf(p, kind, value).filter(([k], i, all) => all.findIndex(([, key]) => key === all[i][1]) === i)
      .map(([k, key, v]) => { const def = workflowOf(p, k).inputs[key]; return `<b>${esc(labelOf(key, def))}: ${esc(optionText(def, v))}</b>`; });
    const target = wf ? ` → <span class="mono">${esc(fileOf(wf))}</span>` : '';
    if (kind === 'release') return `${esc(t('project.settings_fills_release', { value: t(M().CHOICES.release[value] || '') }))}${target}`;
    return items.length ? `${esc(t('project.settings_fills'))} ${items.join(' · ')}${target}` : `${esc(t('project.settings_fills_nothing'))}${target}`;
  }
  function workflowRow(p, kind) {
    const { choices, value } = rowOf(p, kind);
    const tiles = window.WorkflowTiles.tiles({
      kind, value, label: kindLabel(kind), act: 'data-ps-act="pick"', testid: 'settings-workflow-tile',
      choices: choices.map((c) => ({ value: c.value, label: t(c.label) })),
    });
    return `<div class="ps-kind" data-testid="settings-workflow-row-${kind}">
        <h4>${esc(kindLabel(kind))}</h4>
        <div class="ps-kind-body">
          ${tiles}
          <p class="muted small ps-fills" data-testid="settings-workflow-fills-${kind}">${fillsText(p, kind, value)}</p>
        </div>
      </div>`;
  }
  function workflowsBody(p) {
    if (!loaded?.workflows) return `<p class="muted small">${esc(t('project.settings_params_loading'))}</p>`;
    return KINDS().map((kind) => workflowRow(p, kind)).join('');
  }
  // #633: how the work is documented; Standard and Full are not ready yet (the wizard's rule): Light only
  const workModel = (p) => `<div class="ps-block ps-workmodel"><h4>${esc(t('onboarding.work_model_title'))}</h4>
      <div class="wizard-workflow-tiles" role="group" aria-label="${esc(t('onboarding.work_model_title'))}">${M().WORK_MODELS.map((m) => `<button type="button" class="wizard-workflow-tile" aria-pressed="${(p.workModel || M().DEFAULT_WORK_MODEL) === m}"${m === 'light' ? '' : ' disabled'}>
        <span class="wizard-tile-title">${esc(t(`onboarding.work_model_${m}`))}${m === 'light' ? '' : ` <span class="badge">${esc(t('onboarding.coming_soon'))}</span>`}</span><span class="wizard-tile-text">${esc(t(`onboarding.work_model_${m}_text`))}</span></button>`).join('')}</div></div>`;

  // ---- the unsaved changes and the summaries --------------------------------------------------------------------

  function changes(p) {
    const out = [];
    for (const kind of KINDS()) {
      const wf = workflowOf(p, kind);
      const a = cur.saved[kind] || {};
      const b = cur.draft[kind] || {};
      for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])]) {
        if (same(a[key], b[key]) && Object.hasOwn(a, key) === Object.hasOwn(b, key)) continue;
        const def = wf?.inputs?.[key] || {};
        const was = Object.hasOwn(a, key) ? optionText(def, a[key]) : t('project.settings_origin_default_short');
        const now = Object.hasOwn(b, key) ? optionText(def, b[key]) : t('project.settings_origin_default_short');
        out.push({ kind, text: `${kindLabel(kind)} · ${labelOf(key, def)}: ${was} → ${now}` });
      }
    }
    for (const [kind, v] of Object.entries(cur.picks)) {
      if (v && v !== (savedPick(p, kind) || (kind === 'release' ? 'milestone' : null))) out.push({ kind, text: `${kindLabel(kind)} · ${t(M().CHOICES[kind]?.[v] || '') || v}` });
    }
    if (cur.dirty) out.push({ kind: null, text: t('project.settings_change_fields') });
    return out;
  }
  const changedKinds = () => (cur && loaded ? changes(cur.p).map((c) => c.kind).filter(Boolean) : []);

  function summaryOf(p, id) {
    if (id === 'workflows') {
      const f = loaded?.workflows ? rowOf(p, 'feature') : null;
      const feature = f ? t(M().CHOICES.feature[f.value] || '') || f.value : '…';
      return t('project.settings_summary_workflows', { feature, model: t(`onboarding.work_model_${p.workModel || M().DEFAULT_WORK_MODEL}`) });
    }
    if (id === 'params') {
      const wf = workflowOf(p, 'feature');
      if (!wf) return t('project.settings_params_loading');
      const count = (origin) => KINDS().reduce((n, kind) => n + Object.values(resolved(p, kind).origins).filter((o) => o === origin).length, 0);
      return t('project.settings_summary_params', { file: fileOf(wf), mine: count('project'), repo: count('repository') });
    }
    if (id === 'documents') {
      const folder = p.docs?.folder || 'docs/work';
      const other = p.docs?.mode === 'repo' ? (state.projects || []).find((x) => x.id === p.docs.project) : null;
      return other ? `${other.name || other.id} · ${folder}` : t('project.settings_summary_docs_here', { folder });
    }
    if (id === 'general') {
      const where = String(p.repo || p.folder || '').replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '');
      return `${where} · ${p.runDefaults?.base_branch || t('project.settings_summary_default_branch')}`;
    }
    const onOff = (on) => t(on ? 'project.settings_on' : 'project.settings_off');
    return t('project.settings_summary_advanced', { preview: onOff(!!p.localPreview?.command), checks: onOff(!checksAreOff(p)) });
  }

  const menu = (p) => SECTIONS.map((id) => `<button type="button" class="ps-nav-item${cur.section === id ? ' active' : ''}" data-ps-act="section" data-section="${id}" data-testid="project-settings-nav-${id}"${cur.section === id ? ' aria-current="page"' : ''}>
      <span class="ps-nav-icon">${svg(SECTION_ICON[id])}</span><b>${esc(t(`project.settings_section_${id}`))}</b>
      <span class="ps-nav-summary muted small" data-testid="project-settings-summary-${id}">${esc(summaryOf(p, id))}</span></button>`).join('');

  const section = (id, body) => `<section class="ps-sec${cur.section === id ? '' : ' hidden'}" id="ps-sec-${id}" data-testid="project-settings-section-${id}" aria-labelledby="ps-h-${id}">
      <div class="ps-sec-head"><h3 id="ps-h-${id}">${esc(t(`project.settings_section_${id}`))}</h3><p class="muted small">${esc(t(`project.settings_lead_${id}`))}</p></div>
      ${body}
    </section>`;

  function markup(p) {
    const lp = p.localPreview || {};
    return `<div class="ps-page panel" data-testid="project-settings" aria-label="${esc(t('project.settings'))}">
      <form id="ps-form" class="ps-layout" novalidate>
        <nav id="ps-menu" class="ps-menu" data-testid="project-settings-menu" aria-label="${esc(t('project.settings_sections'))}">${menu(p)}</nav>
        <div class="ps-content" data-testid="project-settings-content">
          ${section('workflows', `<div id="ps-workflows">${workflowsBody(p)}</div>${workModel(p)}<div id="ps-project-workflows" class="ps-block"></div>`)}
          ${section('params', `<div id="ps-params">${paramsSection(p)}</div>`)}
          ${section('documents', `<div class="pr-settings-grid">${documents(p)}</div>`)}
          ${section('general', `<div class="pr-settings-grid">
              ${field('ps-name', t('projects.name'), p.name)}
              ${field('ps-description', t('projects.description'), p.description, { optional: true })}
              ${field('ps-repo', t('projects.git_repository'), p.repo, { optional: true, placeholder: t('projects.https_github_com_owner_repo_git') })}
              ${field('ps-folder', t('projects.folder_2'), p.folder, { row: `<button type="button" id="ps-pick" class="btn sm" aria-label="${esc(t('project.settings_pick_folder'))}">…</button>` })}
              ${field('ps-base', t('project.settings_base_branch'), p.runDefaults?.base_branch, { optional: true, hint: t('project.settings_base_branch_hint') })}
              ${baseBehind(p.runDefaults?.base_behind)}
            </div>`)}
          ${section('advanced', `<div class="field">
              <label for="ps-lp-command">${esc(t('projects.local_preview'))} <span class="muted">${esc(t('projects.optional'))}</span></label>
              <div class="row">
                <input type="text" id="ps-lp-install" value="${esc(lp.install || '')}" placeholder="${esc(t('projects.install_npm_ci'))}" aria-label="${esc(t('projects.install_npm_ci'))}" />
                <input type="text" id="ps-lp-command" value="${esc(lp.command || '')}" placeholder="${esc(t('projects.run_npm_start'))}" />
                <input type="text" id="ps-lp-url" value="${esc(lp.url || '')}" placeholder="${esc(t('projects.url_http_localhost_5173'))}" aria-label="${esc(t('projects.url_http_localhost_5173'))}" />
              </div>
              <div id="ps-lp-detected" class="hint pj-lp-detected hidden"></div>
              <div class="hint">${esc(t('projects.how_to_run_a_run_s'))}</div>
            </div>
            ${checks(p)}
            ${check('ps-ignore-scripts', 'project-ignore-scripts', t('projects.install_without_scripts'), t('projects.install_without_scripts_hint'), p.ignoreInstallScripts !== false)}
            ${check('ps-prefer-repo-workflows', 'project-prefer-repository-workflows', t('projects.prefer_repository_workflows'), t('projects.prefer_repository_workflows_hint'), p.preferRepositoryWorkflows)}
            ${check('ps-delete-branch', 'project-delete-branch-after-merge', t('projects.delete_branch_after_merge'), t('projects.delete_branch_after_merge_hint'), p.deleteBranchAfterMerge)}
            <div id="ps-ways-of-working" class="ps-block"></div>`)}
        </div>
        <div id="ps-savebar" class="ps-savebar hidden" role="region" aria-label="${esc(t('project.settings_unsaved_region'))}" data-testid="project-settings-savebar">
          <b id="ps-savebar-count"></b>
          <ul id="ps-savebar-list" class="ps-changes"></ul>
          <p id="ps-error" class="error small" role="alert"></p>
          <div class="ps-savebar-actions">
            <button type="button" id="ps-discard" class="btn ghost" data-testid="project-settings-discard">${esc(t('project.settings_discard'))}</button>
            <button type="submit" id="ps-save" class="btn primary" data-testid="project-settings-save">${esc(t('common.save'))}</button>
          </div>
        </div>
      </form>
    </div>`;
  }

  // the parts that follow a change: the menu's summaries, the rows, the parameters and the save bar; `typing` (a
  // text parameter being typed) keeps the parameters' boxes and redraws only around them
  function refresh({ typing = false } = {}) {
    const p = cur.p;
    const set = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };
    set('#ps-menu', menu(p));
    set('#ps-workflows', workflowsBody(p));
    if (typing) refreshParamsInPlace(p);
    else set('#ps-params', paramsSection(p));
    const list = changes(p);
    set('#ps-savebar-list', list.map((c) => `<li class="ps-change" data-testid="savebar-change">${esc(c.text)}</li>`).join(''));
    const count = $('#ps-savebar-count');
    if (count) count.textContent = t('project.settings_unsaved', { count: list.length });
    $('#ps-savebar')?.classList.toggle('hidden', !list.length);
  }

  function openSection(id) {
    cur.section = id;
    for (const s of SECTIONS) $(`#ps-sec-${s}`)?.classList.toggle('hidden', s !== id);
    refresh();
  }

  function onClick(e) {
    const el = e.target?.closest?.('[data-ps-act]');
    if (!el || !cur) return;
    const { psAct: act, kind, key, value } = el.dataset;
    if (act === 'section') openSection(el.dataset.section);
    else if (act === 'kind') { cur.kind = kind; refresh(); }
    else if (act === 'param') {
      const def = workflowOf(cur.p, kind)?.inputs?.[key] || {};
      setDraft(kind, key, def.type === 'boolean' ? value === 'true' : value);
      refresh();
    } else if (act === 'reset') { resetDraft(kind, key); refresh(); } else if (act === 'pick') {
      for (const [k, input, v] of fillsOf(cur.p, kind, value)) setDraft(k, input, v);
      if (kind === 'fix' || kind === 'release') cur.picks = { ...cur.picks, [kind]: value };
      refresh();
    }
  }

  // a parameter typed in a text box (not an enum); every other field of the form is a fields change, but the
  // project's workflows list (#ps-project-workflows: its selects save on their own, its search finds a workflow)
  function onFieldChange(e) {
    const el = e.target;
    if (!cur || el?.closest?.('#ps-project-workflows')) return;
    if (el?.dataset?.psInput) {
      const { kind, psInput: key } = el.dataset;
      const def = workflowOf(cur.p, kind)?.inputs?.[key] || {};
      const v = String(el.value || '').trim();
      if (!v) { if (hasOwn(kind, key)) resetDraft(kind, key); } else setDraft(kind, key, def.multiple ? v.split(',').map((s) => s.trim()).filter(Boolean) : v);
      refresh({ typing: true });
      return;
    }
    cur.dirty = true;
    refresh();
  }

  // What the folder declares or is detected to run with (#115): "Use it" fills Local preview
  async function detect(p) {
    const box = $('#ps-lp-detected');
    const folder = $('#ps-folder')?.value.trim();
    if (!box || !folder || p.localPreview?.command || typeof api.suggestLocalPreview !== 'function') return;
    let s = null;
    try { s = await api.suggestLocalPreview(folder); } catch { /* an unreadable folder suggests nothing */ }
    if (!s?.command || !cur || cur.id !== p.id) return;
    box.innerHTML = `${esc(t('project.settings_detected'))} ${runAppCommandHtml(s)}${s.url ? ` · ${esc(s.url)}` : ''} <span class="muted">${t('projects.from_value', { value: esc(s.from || 'the folder') })}</span>
      <button type="button" class="btn sm ghost" id="ps-lp-use">${esc(t('projects.use_it'))}</button>`;
    box.classList.remove('hidden');
    $('#ps-lp-use').onclick = () => {
      $('#ps-lp-install').value = s.install || '';
      $('#ps-lp-command').value = s.command;
      $('#ps-lp-url').value = s.url || '';
      cur.detected = s;
      cur.dirty = true;
      box.classList.add('hidden');
      refresh();
    };
  }

  // the project's workflow picks with the rows' new picks (the variant a fix or a release runs with)
  function picksPatch(p) {
    const picks = Object.entries(cur.picks).filter(([kind, v]) => v && v !== savedPick(p, kind));
    if (!picks.length) return {};
    const list = clone(p.workflows || []);
    const listed = Array.isArray(list) ? list : [];
    for (const [kind, variant] of picks) {
      const name = window.DefaultWorkflow.kindWorkflowName(p, p.manifest, kind);
      const at = listed.find((w) => w?.name === name);
      if (at) at.variant = variant;
      else listed.push({ name, variant });
    }
    return { workflows: listed };
  }

  async function save(e, p, box) {
    e?.preventDefault?.();
    const val = (id) => String($(id)?.value || '').trim();
    const command = val('#ps-lp-command');
    // the fields show install / command / URL; a monorepo app's folder and the env are kept
    const kept = cur.detected?.command === command ? cur.detected : p.localPreview || {};
    const base = val('#ps-base');
    const patch = {
      name: val('#ps-name'), description: val('#ps-description'), repo: val('#ps-repo'), folder: val('#ps-folder'),
      localPreview: { cwd: kept.cwd, env: kept.env, install: val('#ps-lp-install'), command, url: val('#ps-lp-url') },
      ignoreInstallScripts: !!$('#ps-ignore-scripts')?.checked,
      preferRepositoryWorkflows: !!$('#ps-prefer-repo-workflows')?.checked,
      deleteBranchAfterMerge: !!$('#ps-delete-branch')?.checked,
      docs: docsOf(val),
      runDefaults: { ...(p.runDefaults || {}), base_branch: base || null, base_behind: val('#ps-base-behind') || null, check_command: checkCommandOf(val) },
      // #267: this project's workflow parameters of every kind (the engine keeps the workflow's project: true ones)
      workflowInputs: clone(cur.draft),
      ...picksPatch(p),
    };
    $('#ps-error').textContent = '';
    if (!patch.name) { $('#ps-error').textContent = t('project.settings_name_required'); return; }
    // an empty folder would resolve to the engine's own folder: the project keeps one
    if (!patch.folder) { $('#ps-error').textContent = t('project.settings_folder_required'); return; }
    const btn = $('#ps-save');
    btn.disabled = true;
    try {
      const saved = await api.updateProject(p.id, patch);
      const record = saved && typeof saved === 'object' ? saved : { ...p, ...patch };
      state.projects = (state.projects || []).map((x) => (x.id === p.id ? { ...x, ...record } : x));
      if (state.pv?.id === p.id) state.pv.project = { ...(state.pv.project || {}), ...record };
      window.CurrentProject?.refresh?.();
      window.WorkflowInputs.forgetHints(p.id); // #50: the Start panel reads the saved defaults
      cur.dirty = false;
      loaded = null; // the detected values and the kinds' workflows are read again
      showToast(t('project.settings_saved', { name: record.name || patch.name }));
      show({ ...p, ...record }, box, { force: true });
    } catch (err) {
      $('#ps-error').textContent = errMsg(err);
    } finally {
      btn.disabled = false;
    }
  }

  // the workflows and the detected values, once per project; a redraw once they are read
  async function load(p) {
    if (loaded?.id === p.id) return;
    loaded = { id: p.id, workflows: null, hints: null };
    const [workflows, hints] = await Promise.all([
      Promise.resolve().then(() => api.listWorkflows?.({ projectId: p.id })).catch(() => []),
      Promise.resolve().then(() => api.projectInputHints?.(p.id)).catch(() => null),
    ]);
    if (loaded.id !== p.id) return;
    const localize = (w) => window.WorkflowInputs.localized?.(w) || w;
    loaded = { id: p.id, workflows: (Array.isArray(workflows) ? workflows : []).map(localize), hints };
    if (cur?.id === p.id) { refresh(); showChecks(p, hints); }
  }

  // #486: the project's workflows (project-workflows.js) live in the Workflows section: the box moves in, and back
  // out before a redraw replaces the section
  // the Ways of working interview (#487, project.js's card) lives in the Advanced section the same way (owner,
  // 2026-12-03: no card left under the settings page)
  function moveWorkflowsList(box, into) {
    for (const [sel, slotSel] of [['#project-workflows', '#ps-project-workflows'], ['.pv-wow', '#ps-ways-of-working']]) {
      const el = $(sel);
      const slot = into ? $(slotSel) : box;
      try {
        if (!el || !slot || el.parentNode === slot) continue;
        if (into) slot.appendChild(el);
        else box.after?.(el);
      } catch { /* a page without it */ }
    }
  }

  // the fields the page shows: the page redraws on run events, the form only when these change
  const signature = (p) => JSON.stringify([p.name, p.description, p.repo, p.folder, p.localPreview, p.runDefaults?.base_branch, p.runDefaults?.base_behind, p.runDefaults?.check_command,
    p.ignoreInstallScripts !== false, !!p.preferRepositoryWorkflows, !!p.deleteBranchAfterMerge, p.docs || null, p.workflowInputs || null, p.workflowKinds || null, p.workflows || null, p.workModel || null]);

  const hasChanges = () => !!cur && (cur.dirty || (loaded ? changes(cur.p).length > 0 : false));

  function show(p, box, { open = false, force = false } = {}) {
    if (!p || !box) return;
    // unsaved changes of this project, or the same saved values, stay as they are (the focus too)
    const sig = signature(p);
    if (!force && cur?.id === p.id && (hasChanges() || cur.sig === sig) && box.querySelector?.('#ps-form')) {
      if (open) box.scrollIntoView?.({ block: 'start' });
      return;
    }
    const keep = cur?.id === p.id ? { section: cur.section, kind: cur.kind } : { section: 'workflows', kind: 'feature' };
    // saved fields changed (a kind's workflow picked in the list, a save): the workflows and hints are read again
    if (cur?.id === p.id && cur.sig !== sig && loaded?.id === p.id) loaded = null;
    cur = { id: p.id, p, dirty: false, detected: null, sig, ...keep, saved: clone(p.workflowInputs), draft: clone(p.workflowInputs), picks: {} };
    moveWorkflowsList(box, false);
    box.innerHTML = markup(p);
    moveWorkflowsList(box, true);
    const form = $('#ps-form');
    form.oninput = onFieldChange;
    form.onchange = onFieldChange;
    form.onclick = onClick;
    // Enter in the workflows list's search finds a workflow, it never saves the page
    form.onsubmit = (e) => {
      if (document.activeElement?.closest?.('#ps-project-workflows')) { e?.preventDefault?.(); return; }
      save(e, p, box);
    };
    $('#ps-save').onclick = (e) => { e?.preventDefault?.(); save(e, p, box); };
    $('#ps-discard').onclick = () => show(p, box, { force: true });
    $('#ps-checks-on').onchange = (e) => { $('#ps-checks').disabled = !$('#ps-checks-on').checked; onFieldChange(e); };
    $('#ps-pick').onclick = async () => {
      const d = await api.pickFolder();
      if (!d) return;
      $('#ps-folder').value = d;
      cur.dirty = true;
      refresh();
      detect({ ...p, localPreview: null });
    };
    if (open) box.scrollIntoView?.({ block: 'start' });
    refresh();
    detect(p);
    if (loaded?.id === p.id) showChecks(p, loaded.hints);
    load(p);
  }

  window.ProjectSettings = { show };
})();
