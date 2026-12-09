/* global esc, t */
// @ts-check
// #304 where the documents live, split out of project-wizard.js (its size cap): the last questions of both step 1s
// (import and create). window.ProjectWizardDocs({ cur, question, render }) gives the wizard, over its state
// (`cur()`: docs, model, projectId, workspaceProjects):
// - html(): wizard-docs, the wizard-question data-question="docs" ("Local only" | "This repository" | "Another
//   repository", each with one line saying what it commits where: onboarding.new_docs_<v>_text), then for another repository data-question="docs-repo" ("An existing one": the
//   select wizard-docs-repo of candidates(); "A new one": wizard-docs-new-manual (Craftorio does not create it yet),
//   wizard-docs-new-name and data-question="docs-visibility",
//   Private by default, wizard-docs-lockdown when private), each its own group (`question` is the wizard's renderer);
// - candidates(): the workspace's other projects with a folder, never the one the wizard makes (id, repository, name);
// - patch(): the project's `docs` at Finish ({ mode: 'local' } | { mode: 'repo', project } | { mode: 'new', name,
//   visibility }), null for this repository (cleanDocs, packages/engine/domains/project/projects.js);
// - where(): the answer, else the default: #475 "Local only" on an import (never commit into a repository that is not
//   Craftorio's unless asked), "This repository" for a project Craftorio creates (model.source 'new');
// - declared(): the repository manifest's `docs` ({ repo, folder }, cur().manifest) while the question is unanswered,
//   else null: then no answer is picked, wizard-docs-manifest says the repository declares it, and patch() is null
//   (the engine follows the manifest, docs-location.js);
// - complete(): false while "Another repository" lacks its repository or its new name (step 1's Next stays off);
// - onClick(act, e) / onInput(e, id): a documents' answer (redrawn) or field (no redraw, then afterInput); true
//   when it was one.
// cur().docs is never in cur().answers: onboarding:create validates those. Uses app.js globals (esc, t), window.Select.

(function () {
  /** @param {unknown} u */
  const bare = (u) => String(u || '').trim().replace(/\.git$/, '').toLowerCase();

  /** @param {{ cur: () => any, question: (q: string, locked: string, opts: object) => string, render: () => void, afterInput?: () => void }} deps */
  window.ProjectWizardDocs = function ({ cur, question, render, afterInput = () => {} }) {
    /** @param {string} q @param {string[]} answers @param {string | undefined} picked @param {string} [title] */
    const ask = (q, answers, picked, title) => question(q, '', { answers, picked, act: 'docs-answer', plain: true, lines: q === 'docs', title });

    // #475 the answer, else the default by where the project comes from (the saved choice always wins)
    const where = () => (cur().docs || {}).where || (cur().model.source === 'new' ? 'project' : 'local');
    // #475 the repository's manifest declares `docs` (cur().manifest, project-wizard-workflows.js loadManifest) and the
    // question was not answered: Finish saves nothing, so the manifest decides (#308: only an explicit choice wins over it)
    const declared = () => (!(cur().docs || {}).where && cur().manifest?.docs) || null;

    function candidates() {
      const c = cur();
      const repo = bare(c.model.repository);
      const name = String(c.model.name || '').trim().toLowerCase();
      return (c.workspaceProjects || []).filter((/** @type {any} */ p) => p.folder && p.id !== c.projectId
        && !(repo && bare(p.repo) === repo) && !(name && String(p.name || '').trim().toLowerCase() === name));
    }

    function html() {
      const d = cur().docs || {};
      let more = '';
      if (where() === 'repo') {
        more += ask('docs-repo', ['existing', 'new'], d.repo, 'onboarding.new_docs_which'); // its own title: new_docs_repo is an answer
        if (d.repo === 'existing') {
          const options = [['', t('onboarding.new_docs_pick')], ...candidates().map((/** @type {any} */ p) => [p.id, p.name || p.id])];
          more += `<label class="wizard-field"><span>${esc(t('onboarding.new_docs_repo_label'))}</span>
          ${window.Select.markup(`id="wizard-docs-repo" data-testid="wizard-docs-repo" aria-label="${esc(t('onboarding.new_docs_repo_label'))}"`, options, d.project || '')}</label>`;
        } else if (d.repo === 'new') {
          // said here, not only in Finish's toast: Craftorio does not create the repository yet (refuseNewDocsRepo)
          more += `<p class="muted small" data-testid="wizard-docs-new-manual">${esc(t('onboarding.new_docs_manual'))}</p>
          <label class="wizard-field"><span>${esc(t('onboarding.new_docs_name_label'))}</span>
          <input id="wizard-docs-new-name" data-testid="wizard-docs-new-name" type="text" spellcheck="false" value="${esc(d.name || '')}"></label>
          ${ask('docs-visibility', ['public', 'private'], d.visibility)}
          ${d.visibility === 'private' ? `<p class="muted small" data-testid="wizard-docs-lockdown">${esc(t('onboarding.new_docs_lockdown'))}</p>` : ''}`;
        }
      }
      const m = declared();
      const said = m ? `<p class="muted small" data-testid="wizard-docs-manifest">${esc(t('onboarding.new_docs_manifest'))}${m.repo ? ` · <span class="mono">${esc(m.repo)}</span>` : ''}</p>` : '';
      return `<div class="wizard-docs" data-testid="wizard-docs">${ask('docs', ['local', 'project', 'repo'], m ? '' : where())}${said}${more}</div>`;
    }

    // whether the choice can be saved: "Another repository" needs its repository picked or its new name typed, so an
    // incomplete one keeps step 1's Next off instead of falling back to this repository at Finish
    // (patch() holds the rule: an answered "Another repository" gives a patch)
    function complete() {
      return where() !== 'repo' || !!patch();
    }

    function patch() {
      const d = cur().docs || {};
      const w = where();
      const name = String(d.name || '').trim();
      if (declared()) return null;
      if (w === 'local') return { mode: 'local' };
      // clicked, not the creation's default: saved so it wins over a manifest that declares docs (#308, #475)
      // (explicit: cleanDocs keeps the default folder only with it, as project-settings.js saves it)
      if (d.where === 'project') return { mode: 'project', folder: 'docs/work', explicit: true };
      if (w === 'repo' && d.repo === 'existing' && d.project) return { mode: 'repo', project: d.project };
      if (w === 'repo' && d.repo === 'new' && name) return { mode: 'new', name, visibility: d.visibility === 'public' ? 'public' : 'private' };
      return null;
    }

    // a new repository starts private
    /** @param {string} act @param {any} e */
    function onClick(act, e) {
      if (act !== 'docs-answer') return false;
      const chip = e.target.closest('[data-question]');
      const field = /** @type {Record<string, string>} */ ({ docs: 'where', 'docs-repo': 'repo', 'docs-visibility': 'visibility' })[chip.dataset.question];
      const c = cur();
      c.docs = { ...(c.docs || {}), [field]: chip.dataset.value };
      if (field === 'repo' && chip.dataset.value === 'new' && !c.docs.visibility) c.docs.visibility = 'private';
      render();
      return true;
    }

    /** @param {any} e @param {string} id */
    function onInput(e, id) {
      const field = /** @type {Record<string, string>} */ ({ 'wizard-docs-repo': 'project', 'wizard-docs-new-name': 'name' })[id];
      if (!field) return false;
      const c = cur();
      c.docs = { ...(c.docs || {}), [field]: String(e.target.value || '') };
      afterInput(); // no redraw (the caret stays): Next follows complete()
      return true;
    }

    return {
      candidates,
      complete,
      declared,
      html,
      onClick,
      onInput,
      patch,
      where,
    };
  };
})();
