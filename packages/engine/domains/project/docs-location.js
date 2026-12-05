// #259 where a project's SDLC documents live (intent, spec, plan, test, maintain of each work item), the one
// place that answers it. The project record's `docs` (cleanDocs, projects.js):
//   - none, or { mode: 'project', folder? }: the project's own repository, `folder` (docs/work by default);
//   - { mode: 'repo', project: <id>, folder? }: another workspace project's repository (a documents repository,
//     e.g. Craftorio's craftorio-docs with its items under `intents/`); the app commits there, and pushes
//     only with #290's `push: true` (Project Settings › Documents, "Commit and push automatically", off by default).
// - docsLocation(projectsDir, projectOrId) → { mode, repo, folder, docsProjectId, separate, push }: `repo` the git
//   folder the documents are in (absolute), `folder` relative to it with `/`, `push` true only for a separate
//   repository with the setting on; throws a plain error when the documents project is unknown or has no folder yet.
// - docsRunInputs(location) → { docs_repo, docs_folder, docs_branch, docs_push }: what a workflow declaring
//   `docs_folder` gets at its start (service/areas/runs.js): empty docs_repo / docs_branch and docs_push 'no' in
//   the project's own repository, so its prompts and its worktree are today's (the product is never pushed).
// The names avoid `path` / `dir`: chain-model.js fills those inputs of a chained run with the previous
// run's folder.
// @ts-check
'use strict';

const projects = require('./projects');
const { listBranches } = require('./project-inputs');
const { DOCS_FOLDER } = require('../../engine/work-item');

/** @param {any} project */
function docsSetting(project) {
  const d = project?.docs;
  if (d && d.mode === 'repo' && d.project) return { mode: 'repo', project: String(d.project), folder: d.folder || DOCS_FOLDER, push: d.push === true };
  return { mode: 'project', project: null, folder: (d && d.mode === 'project' && d.folder) || DOCS_FOLDER, push: false };
}

/**
 * @param {string} projectsDir
 * @param {any} projectOrId
 */
function docsLocation(projectsDir, projectOrId) {
  const project = typeof projectOrId === 'string' ? projects.readProject(projectsDir, projectOrId) : projectOrId;
  if (!project) throw new Error('Unknown project.');
  const setting = docsSetting(project);
  if (setting.mode !== 'repo') {
    return { mode: 'project', repo: project.folder || null, folder: setting.folder, docsProjectId: null, separate: false, push: false };
  }
  let docsProject = null;
  try { docsProject = projects.readProject(projectsDir, setting.project); } catch { docsProject = null; }
  if (!docsProject) throw new Error(`The documents project ${setting.project} of ${project.name || project.id} does not exist: choose another one in the project's Settings.`);
  if (!docsProject.folder) throw new Error(`The documents project ${docsProject.name || docsProject.id} has no folder yet.`);
  const separate = docsProject.folder !== project.folder;
  return { mode: 'repo', repo: docsProject.folder, folder: setting.folder, docsProjectId: docsProject.id, separate, push: setting.push && separate };
}

/** @param {{ repo: string | null, folder: string, separate: boolean, push?: boolean }} location */
async function docsRunInputs(location) {
  if (!location?.separate || !location.repo) return { docs_repo: '', docs_folder: location?.folder || DOCS_FOLDER, docs_branch: '', docs_push: 'no' };
  const { defaultBranch } = await listBranches(location.repo);
  return { docs_repo: location.repo, docs_folder: location.folder, docs_branch: defaultBranch || '', docs_push: location.push ? 'yes' : 'no' };
}

module.exports = { docsLocation, docsRunInputs, docsSetting };
