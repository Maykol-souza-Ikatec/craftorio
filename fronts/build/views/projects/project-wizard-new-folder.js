/* global esc, t */
// @ts-check
// The create step's folder (#99), split out of project-wizard.js (its size cap): a new project's repository goes
// to <workspace>/repos/<name>, like an import's (its record stays in projects/). window.ProjectWizardNewFolder({ cur })
// gives the wizard, over its state (`cur()`: projectId, model, taken, takenFolders, refusedFolder):
// - name() / path(): the folder it really gets (#108: <slug>-2… when a project holds the slug; a resumed project
//   keeps its id), and the line wizard-new-folder shows; a resumed project's line is its record's folder
//   (a project made before #99 stays in projects/<id>), never rebuilt from the slug;
// - remember(list): the listed projects' ids and folders (api.listProjects at open), by id too (recordFolders);
// - taken() / takenText(): the folder already holds an imported project's clone (a listed project's folder
//   …/repos/<name>), or the engine refused it at Next: wizard-new-folder-taken names it and Next stays off;
// - refused(message): true when a create error is the engine's refusal of that folder (it is remembered);
// - html() / paint(): the two lines (wizard-new-folder, wizard-new-folder-taken) and their update in place.
// Uses app.js globals (esc, t) and window.OnboardingModel.

(function () {
  /** @param {string} folder @param {string} name */
  const endsInRepos = (folder, name) => String(folder || '').replace(/\\/g, '/').toLowerCase().endsWith(`/repos/${name}`.toLowerCase());

  /** @param {{ cur: () => any }} deps */
  window.ProjectWizardNewFolder = function ({ cur }) {
    const M = window.OnboardingModel;
    const name = () => cur().projectId || M.newProjectFolderName(cur().model.name, cur().taken);
    // a resumed project shows its record's folder (a pre-#99 one is in projects/), never one rebuilt from the slug
    const recorded = () => (cur().projectId && cur().recordFolders?.[cur().projectId]) || '';
    const path = () => recorded() || `<workspace>/repos/${name()}`; // i18n-ignore
    /** @param {Array<{ id: string, folder?: string }>} list */
    function remember(list) {
      cur().taken = list.map((p) => p.id);
      cur().takenFolders = list.map((p) => p.folder).filter(Boolean);
      cur().recordFolders = Object.fromEntries(list.filter((p) => p.folder).map((p) => [p.id, p.folder]));
    }
    function taken() {
      const c = cur();
      if (!c || c.projectId || c.model.source !== 'new' || !c.model.name.trim()) return false;
      return c.refusedFolder === name() || (c.takenFolders || []).some((/** @type {string} */ f) => endsInRepos(f, name()));
    }
    const takenText = () => (taken() ? t('onboarding.new_folder_taken', { folder: path() }) : '');
    /** @param {string} message */
    function refused(message) {
      if (!cur() || !endsInRepos(String(message).split(' is not empty')[0], name())) return false;
      cur().refusedFolder = name();
      return true;
    }
    // the two lines' markup, then their update in place as the name is typed
    const html = () => `<p class="mono wizard-work-model-path" id="wizard-new-folder" data-testid="wizard-new-folder" title="${esc(path())}">${esc(path())}</p>
            <p class="error small" id="wizard-new-folder-taken" data-testid="wizard-new-folder-taken" role="alert"${taken() ? '' : ' hidden'}>${esc(takenText())}</p>`;
    function paint() {
      const folder = document.getElementById('wizard-new-folder');
      if (folder) { folder.textContent = path(); folder.setAttribute?.('title', path()); }
      const line = document.getElementById('wizard-new-folder-taken');
      if (line) { line.hidden = !taken(); line.textContent = takenText(); }
    }
    return { html, name, paint, path, refused, remember, taken, takenText };
  };
})();
