// @ts-check
// #267: the workflow tiles the new-project wizard (fronts/build/views/projects/project-wizard-workflows.js, its
// answers in project-wizard.js) and the project's Settings › Workflows rows
// (fronts/analyser/views/project/project-settings.js) draw alike:
// - ICONS: the answers' icons (16px strokes), by question and value (mode, ci, release, tests, kind);
// - iconOf(kind, value): a workflow row's tile icon: what the variant tests first (feature, fix: its title says the
//   mode), else the value's own (release, CI, mode: #291's per-type mode tiles);
// - tile({ kind, value, label, pressed, act, testid, disabled }): one tile, a <button class="wizard-workflow-tile">:
//   the label's first part (before " · ") is its title, the rest its line, the whole label its tooltip; aria-pressed
//   when picked; data-act / data-kind / data-value for the caller's click handler (`act`: its attribute name and
//   value, e.g. 'data-act="workflow-pick"');
// - tiles({ kind, choices: [{ value, label }], value, label, act, testid, disabled }): a row's tiles in a
//   role="group" (aria-label `label`).
// Browser only: window.WorkflowTiles (loaded before the fronts' views; uses no app global but its own escaping).
(function () {
  const ICONS = {
    mode: { local: 'M2.5 3.5h11v7h-11zM1 13h14', remote: 'M4 5.5v5M5.5 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5.5 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M13.5 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M12 10.5V7a2 2 0 0 0-2-2H7.5M9 3.5 7.5 5 9 6.5' },
    ci: { none: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M4.2 11.8l7.6-7.6', release: 'M2.5 5 8 2.5 13.5 5v6L8 13.5 2.5 11zM2.5 5 8 7.5 13.5 5M8 7.5v6', 'pr+release': 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M5.5 8.2l1.8 1.8 3.4-3.8' },
    release: { milestone: 'M2.5 2.5h5l6 6-5 5-6-6zM5.3 5.3h.01', 'per-merge': 'M6 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M6 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M13 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M4.5 5.5v5M4.5 5.5c0 2.5 2 3.5 5.5 3.5', train: 'M3 3.5h10v9H3zM3 6.5h10M5.5 2v3M10.5 2v3', 'rc-stable': 'M2.5 8h7M7 4.5 10.5 8 7 11.5M13 4v8' },
    tests: { e2e: 'M2 3.5h12v9H2zM2 6h12M5.8 9.3l1.4 1.4 3-3.1', code: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5' },
    kind: { frontend: 'M2 3.5h12v9H2zM2 6h12', 'full-stack': 'M8 2.5 2.5 5.5 8 8.5l5.5-3zM2.5 8 8 11l5.5-3M2.5 10.5 8 13.5l5.5-3', backend: 'M2.5 3h11v4h-11zM2.5 9h11v4h-11zM5 5h.01M5 11h.01' },
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const iconOf = (kind, value) => (kind === 'release' || kind === 'ci' || kind === 'mode' ? ICONS[kind]?.[value] : ICONS.tests[String(value).endsWith('e2e') ? 'e2e' : 'code']) || '';

  function tile({ kind, value, label, pressed = false, act = '', testid = '', disabled = false }) {
    const text = String(label ?? '');
    const [title, ...rest] = text.split(' · ');
    return `<button type="button" class="wizard-workflow-tile" title="${esc(text)}" ${act} data-kind="${esc(kind)}" data-value="${esc(value)}"${testid ? ` data-testid="${esc(testid)}"` : ''} aria-pressed="${!!pressed}"${disabled ? ' disabled' : ''}>
      <span class="wizard-tile-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="${iconOf(kind, value)}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      <span class="wizard-tile-title">${esc(title)}</span>${rest.length ? `<span class="wizard-tile-text">${esc(rest.join(' · '))}</span>` : ''}</button>`;
  }

  const tiles = ({ kind, choices, value, label, act, testid, disabled }) => `<div class="wizard-workflow-tiles" role="group" aria-label="${esc(label)}" data-count="${choices.length}">${choices
    .map((c) => tile({ kind, value: c.value, label: c.label, pressed: c.value === value, act, testid, disabled })).join('')}</div>`;

  window.WorkflowTiles ={ ICONS, iconOf, tile, tiles };
})();
