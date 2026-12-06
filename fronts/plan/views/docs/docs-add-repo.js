/* global api, $, errMsg, t */
// #308 Documents screen (views/docs/docs.js): the repository's manifest (.craftorio/project.yaml `docs`) names a
// documents repository that is not a workspace project (docs:location's `missing`). notice() draws the notice in the
// list area (DocsList.missingRepoHtml: "<project>'s documents live in <repo>" with Add <name>) and hides the New item composer, so
// no write-doc run starts meanwhile (runs:start refuses it too); click() handles its
// Add button (data-docs-add-repo, delegated from #docs-list): projects:create with checkAccess (a private or
// unreachable repository is refused before anything is cloned, the reason shown in the notice and #docs-list-error),
// then the list reloads, and again once the clone is ready. Nothing is written to the project's settings: the
// manifest's location finds the new project by its remote, push off (#290). Browser: window.DocsAddRepo.
(() => {
  const CLONE_POLL_MS = 1000;
  const CLONE_POLLS = 120; // two minutes for a clone, then the list shows what it has
  const add = { busy: false, error: '' };
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  // a GitHub owner/name becomes its clone URL, a git URL stays as written: the engine's own rule (OnboardingModel)
  const cloneUrlOf = (repo) => window.OnboardingModel.repoCloneUrl(repo);

  // the notice for docs:location's answer, with why the last Add failed
  // the notice, '' when the project's documents are not missing; #319 the New item composer (#docs-new-item) hides while they are
  function notice(projectId, location, projectName) {
    const missing = !!(projectId && location?.missing);
    document.querySelector('#docs-new-item')?.classList.toggle('hidden', missing);
    return missing ? window.DocsList.missingRepoHtml(location, projectName || projectId, add) : '';
  }

  // waits for the new project's clone: throws its error when it failed
  async function cloned(made, name) {
    for (let i = 0; made?.id && made.status === 'cloning' && i < CLONE_POLLS; i++) {
      await wait(CLONE_POLL_MS);
      const now = (await api.listProjects())?.find?.((p) => p.id === made.id);
      if (now?.status === 'cloning') continue;
      if (now?.status === 'failed') throw new Error(now.cloneError || t('docs.add_repo_failed', { name }));
      return; // cloned (or no longer listed)
    }
  }

  // a click in the list: Add <repo> when it is on its button (true), else false; refresh() reloads the screen
  function click(e, refresh) {
    const btn = e.target.closest('[data-docs-add-repo]');
    if (!btn) return false;
    const repo = btn.dataset.docsAddRepo;
    if (add.busy || !repo) return true;
    run(repo, refresh);
    return true;
  }

  async function run(repo, refresh) {
    const name = window.DocsList.repoName(repo);
    Object.assign(add, { busy: true, error: '' });
    try {
      const made = await api.createProject({ name, repo: cloneUrlOf(repo), checkAccess: true });
      await refresh();
      await cloned(made, name);
    } catch (e) {
      add.error = errMsg(e);
    } finally { add.busy = false; }
    await refresh();
    const box = $('#docs-list-error');
    if (add.error && box) box.textContent = add.error;
  }

  window.DocsAddRepo = { click, cloneUrlOf, notice };
})();
