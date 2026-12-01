// Screenshot seed of the Projects screen (--view projects, #354: Code & Build in the menu, before
// Backlog), opened from its menu entry: the demo project's card; --mode empty: no project (the empty
// state with New project); --mode two: a second project beside the demo one; --mode unfinished (#741):
// a second project whose onboarding stopped at its analysis step (its card shows "Onboarding not finished" · Continue).
// #197: --mode fork: the demo project is a fork (Fork + PR, #738) whose main is 3 commits behind the original
// (a local folder as `upstream`, tags v3.3.3 → v3.6.5) and 2 ahead: its card's "Behind the original" line with
// Sync with the original; --mode fork-synced: the same fork with nothing to bring in (the button disabled).

const fs = require('fs');
const path = require('path');
const { gitRepo } = require('../helpers');

// #197: the original (a folder under the workspace, the `upstream` remote) and the demo project's folder as its
// fork: `behind` of the original's commits missing from the fork's main (fetched: the screen counts from the
// last fetch), two commits of its own
function demoFork(ws, projects, project, { behind }) {
  const original = path.join(ws.root, 'demo-original');
  const repos = { [original]: gitRepo(original), [project.folder]: gitRepo(project.folder) };
  const git = (dir, a) => repos[dir](['-c', 'core.autocrlf=false', '-c', 'tag.gpgSign=false', '-c', 'commit.gpgSign=false', ...a]);
  const commit = (dir, file, message) => {
    fs.writeFileSync(path.join(dir, file), `${message}\n`);
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', message]);
  };
  git(original, ['init', '-q', '-b', 'main']);
  commit(original, 'CHANGELOG.md', 'release: v3.3.3');
  git(original, ['tag', 'v3.3.3']);
  git(project.folder, ['init', '-q', '-b', 'main']);
  git(project.folder, ['remote', 'add', 'upstream', original]);
  git(project.folder, ['fetch', '-q', 'upstream', 'main']);
  git(project.folder, ['reset', '-q', '--hard', 'upstream/main']);
  commit(project.folder, 'LOCAL.md', 'Local run: cache the invoice totals');
  commit(project.folder, 'LOCAL.md', 'Local run: export in CSV');
  for (let i = 1; i <= behind; i++) commit(original, 'CHANGELOG.md', i === behind ? 'release: v3.6.5' : `upstream change ${i}`);
  if (behind) git(original, ['tag', 'v3.6.5']);
  git(project.folder, ['fetch', '-q', '--tags', 'upstream', 'main']);
  projects.updateProject(ws.projects, project.id, { fork: { url: 'https://github.com/me/demo-app', upstream: 'https://github.com/example/demo-app' } });
}

async function seed({ args, ws, project, projects, workspace }) {
  if (args.mode === 'fork' || args.mode === 'fork-synced') demoFork(ws, projects, project, { behind: args.mode === 'fork' ? 3 : 0 });
  if (args.mode === 'empty') {
    projects.removeProject(ws.projects, project.id);
    fs.rmSync(path.join(ws.backlog, `${project.id}.json`), { force: true });
    workspace.writeSettings(ws, { lastProject: null });
  }
  if (args.mode === 'two' || args.mode === 'unfinished') {
    // the repository is set afterwards: createProject would clone it
    const second = await projects.createProject(ws.projects, { name: 'billing-api', description: 'Invoices and payments service (simulated data)' });
    const onboarding = args.mode === 'unfinished'
      ? { step: 'analysis', finished: false, picks: { repo: 'https://github.com/example/billing-api', name: 'billing-api' } }
      : undefined;
    projects.updateProject(ws.projects, second.id, { repo: 'https://github.com/example/billing-api', onboarding });
  }
}

module.exports = {
  demoFork,
  modes: ['empty', 'fork', 'fork-synced', 'two', 'unfinished'],
  seed,
};
